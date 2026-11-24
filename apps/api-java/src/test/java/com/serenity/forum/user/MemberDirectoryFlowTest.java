package com.serenity.forum.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The public member directory: how it is sorted and how it is narrowed.
 *
 * <p>The directory is the page a newcomer opens to see who is around. It used
 * to accept any {@code sort} value and silently answer the ranking by trophy
 * points, so a typo in a shared link produced a plausible but wrong page; an
 * unknown order is now a 400 with the accepted values spelled out. The filter
 * by username is a contains-match, case-insensitive, and never lists deleted
 * accounts, which the directory already kept out.</p>
 */
class MemberDirectoryFlowTest extends BaseIntegrationTest {

    @Test
    void anUnknownSortIsRejectedInsteadOfSilentlyRankingByPoints() throws Exception {
        mockMvc.perform(get("/api/members").param("sort", "basura"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(
                        "Orden desconocido: basura. Usa points, posts, likes o newest."));

        // Absent or blank keeps the historical default, so old links still open.
        mockMvc.perform(get("/api/members")).andExpect(status().isOk());
        mockMvc.perform(get("/api/members").param("sort", " ")).andExpect(status().isOk());
        for (String sort : List.of("points", "posts", "likes", "newest")) {
            mockMvc.perform(get("/api/members").param("sort", sort)).andExpect(status().isOk());
        }
    }

    @Test
    void followerListsArePagedNewestFirstAndClampedLikeEveryPublicList() throws Exception {
        String followed = registerNamed("seguida");
        String first = registerNamed("primera");
        String second = registerNamed("segunda");
        String third = registerNamed("tercera");
        for (String follower : List.of(first, second, third)) {
            postAs("/api/members/" + followed + "/follow", login(follower, "Serenidad123"), null)
                    .andExpect(status().isCreated());
        }

        JsonNode page = jsonOf(getAs("/api/members/" + followed + "/followers?page=0&size=2", null));
        assertThat(usernames(page)).containsExactly(third, second);
        assertThat(page.path("totalElements").asInt()).isEqualTo(3);
        assertThat(page.path("totalPages").asInt()).isEqualTo(2);
        assertThat(usernames(jsonOf(getAs("/api/members/" + followed + "/followers?page=1&size=2", null))))
                .containsExactly(first);

        // An absurd size is clamped, never served whole (S-104).
        JsonNode clamped = jsonOf(getAs("/api/members/" + followed + "/followers?size=100000", null));
        assertThat(clamped.path("size").asInt()).isEqualTo(100);
        JsonNode following = jsonOf(getAs("/api/members/" + first + "/following?size=100000", null));
        assertThat(usernames(following)).containsExactly(followed);
        assertThat(following.path("size").asInt()).isEqualTo(100);
    }

    @Test
    void theFilterMatchesAnyPartOfTheUsernameIgnoringCase() throws Exception {
        String suffix = String.valueOf(System.nanoTime() % 1_000_000);
        register("Lirio" + suffix + "x");
        register("azulLIRIO" + suffix);
        register("Amapola" + suffix);

        List<String> found = usernames(jsonOf(mockMvc.perform(get("/api/members")
                .param("q", "LIRIO" + suffix).param("sort", "newest"))));
        assertThat(found).hasSize(2)
                .allSatisfy(name -> assertThat(name.toLowerCase()).contains("lirio" + suffix));

        JsonNode page = jsonOf(mockMvc.perform(get("/api/members").param("q", "amapola" + suffix)));
        assertThat(page.path("totalElements").asInt()).isEqualTo(1);
        assertThat(usernames(page).get(0)).startsWith("Amapola");

        // Blank filter is no filter: the whole directory comes back.
        JsonNode all = jsonOf(mockMvc.perform(get("/api/members").param("q", "   ")));
        assertThat(all.path("totalElements").asInt()).isGreaterThanOrEqualTo(3);

        // Nobody is called like this; an empty page, not an error.
        mockMvc.perform(get("/api/members").param("q", "zz" + suffix + "nadie"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void anOverlongFilterIsBoundedRatherThanRejected() throws Exception {
        // Usernames are 20 characters at most, so a longer filter cannot match
        // anybody; the directory bounds what reaches the database and answers
        // an empty page instead of a 400 or a query the size of the request.
        mockMvc.perform(get("/api/members").param("q", "y".repeat(2_000)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
    }

    @Test
    void theRankFilterKeepsOneStepOfTheLadderOrTheTeam() throws Exception {
        String suffix = String.valueOf(System.nanoTime() % 1_000_000);
        String newcomer = registerNamed("Brote" + suffix);
        String token = login("EquipoSerenidad", "Serenidad2026");

        // A fresh account has no points yet: it is on the first step and nowhere else.
        JsonNode firstStep = jsonOf(mockMvc.perform(get("/api/members").param("rank", "new")
                .param("q", "brote" + suffix).param("sort", "newest")));
        assertThat(usernames(firstStep)).containsExactly(newcomer);
        firstStep.path("items").forEach(item -> assertThat(item.path("trophyPoints").asInt()).isLessThan(15));
        for (String step : List.of("active", "known", "veteran", "expert", "legend")) {
            JsonNode page = jsonOf(mockMvc.perform(get("/api/members").param("rank", step)
                    .param("q", "brote" + suffix)));
            assertThat(usernames(page)).as(step).isEmpty();
        }

        // The team is a rank of its own, by role and not by points.
        JsonNode team = jsonOf(getAs("/api/members?rank=team&size=100", token));
        assertThat(usernames(team)).contains("EquipoSerenidad", "admin").doesNotContain(newcomer);
        team.path("items").forEach(item -> assertThat(item.path("staff").asBoolean()).isTrue());

        // Blank keeps everyone; an unknown rank is a 400 like an unknown sort.
        mockMvc.perform(get("/api/members").param("rank", " ")).andExpect(status().isOk());
        mockMvc.perform(get("/api/members").param("rank", "jefes"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(
                        "Rango desconocido: jefes. Usa team o el nombre de un peldaño de la escalera."));
    }

    @Test
    void wildcardsAndTheEscapeCharacterAreTakenLiterally() throws Exception {
        String suffix = String.valueOf(System.nanoTime() % 1_000_000);
        String underscored = registerNamed("li_rio" + suffix);
        registerNamed("lixrio" + suffix);

        // `_` is a character of the name, not "any character": only the underscored one matches.
        assertThat(usernames(jsonOf(mockMvc.perform(get("/api/members").param("q", "li_rio" + suffix)))))
                .containsExactly(underscored);
        // `%` is not "anything": nobody is called like that, and the directory is not listed whole.
        assertThat(jsonOf(mockMvc.perform(get("/api/members").param("q", "%"))).path("totalElements").asInt())
                .isZero();
        assertThat(jsonOf(mockMvc.perform(get("/api/members").param("q", "li%rio" + suffix)))
                .path("totalElements").asInt()).isZero();
        // A trailing backslash or the escape character itself: an empty page, never a database error.
        for (String odd : List.of("\\", "li\\", "!", "li!rio", "!%")) {
            mockMvc.perform(get("/api/members").param("q", odd)).andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(0));
            mockMvc.perform(get("/api/search/quick").param("q", odd)).andExpect(status().isOk());
        }
        // The same rule in the rank-narrowed queries.
        assertThat(usernames(jsonOf(mockMvc.perform(get("/api/members").param("rank", "new")
                .param("q", "li_rio" + suffix))))).containsExactly(underscored);
    }

    private static List<String> usernames(JsonNode page) {
        List<String> names = new ArrayList<>();
        page.path("items").forEach(item -> names.add(item.path("username").asText()));
        return names;
    }
}
