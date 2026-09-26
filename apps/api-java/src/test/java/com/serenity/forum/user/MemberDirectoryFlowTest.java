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

    private static List<String> usernames(JsonNode page) {
        List<String> names = new ArrayList<>();
        page.path("items").forEach(item -> names.add(item.path("username").asText()));
        return names;
    }
}
