package com.serenity.forum.search;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Advanced search filters: forum, time window, titles only and ordering.
 */
class SearchFilterFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Test
    void filtersNarrowTheKeywordSearchWithoutWideningIt() throws Exception {
        String member = registerNamed("searchfilter");
        String token = login(member, PASSWORD);
        String word = "filtrable" + System.nanoTime() % 100000;

        long inHabits = createThread(token, "habitos", "Rutina " + word + " de mañana",
                "Primer contenido con la palabra " + word + " dentro del texto");
        long inAnxiety = createThread(token, "ansiedad", "Respirar " + word + " antes del examen",
                "Segundo contenido con la palabra " + word + " dentro del texto");
        // A thread whose title lacks the word but whose message carries it.
        long onlyInBody = createThread(token, "habitos", "Un hilo sin la palabra en el título",
                "Tercer contenido que sí menciona " + word + " en el cuerpo");
        // Two replies make the anxiety thread the busiest one.
        postAs("/api/threads/" + inAnxiety + "/posts", token,
                "{\"content\":\"Primera respuesta que también dice " + word + "\"}").andExpect(status().isCreated());
        postAs("/api/threads/" + inAnxiety + "/posts", token,
                "{\"content\":\"Segunda respuesta sin la palabra buscada aquí\"}").andExpect(status().isCreated());

        // Forum filter: threads match by title, so «habitos» yields one thread
        // but two messages (the body-only thread shows up as a message), and
        // no member section (members belong to no forum).
        JsonNode habits = jsonOf(getAs("/api/search?q=" + word + "&category=habitos", null)
                .andExpect(status().isOk()));
        assertThat(threadIds(habits)).containsExactly(inHabits);
        assertThat(habits.path("posts").path("totalElements").asLong()).isEqualTo(2);
        assertThat(habits.path("posts").path("items").findValues("threadId"))
                .extracting(JsonNode::asLong).containsExactlyInAnyOrder(inHabits, onlyInBody);
        assertThat(habits.path("members").path("totalElements").asLong()).isZero();

        // Titles only: messages and members stay empty.
        JsonNode titles = jsonOf(getAs("/api/search?q=" + word + "&in=titles", null).andExpect(status().isOk()));
        assertThat(threadIds(titles)).containsExactlyInAnyOrder(inHabits, inAnxiety);
        assertThat(titles.path("posts").path("totalElements").asLong()).isZero();
        assertThat(titles.path("members").path("items")).isEmpty();

        // Ordering: most replies first, then oldest activity first.
        JsonNode byReplies = jsonOf(getAs("/api/search?q=" + word + "&order=replies", null)
                .andExpect(status().isOk()));
        assertThat(threadIds(byReplies).get(0)).isEqualTo(inAnxiety);
        JsonNode oldest = jsonOf(getAs("/api/search?q=" + word + "&order=oldest", null).andExpect(status().isOk()));
        assertThat(threadIds(oldest).get(0)).isEqualTo(inHabits);
        assertThat(oldest.path("posts").path("items").get(0).path("post").path("content").asText())
                .contains("Primer contenido");

        // Time window: everything was just written, so «day» keeps it all.
        JsonNode today = jsonOf(getAs("/api/search?q=" + word + "&since=day", null).andExpect(status().isOk()));
        assertThat(threadIds(today)).containsExactlyInAnyOrder(inHabits, inAnxiety);
        assertThat(today.path("posts").path("totalElements").asLong()).isEqualTo(4);

        // Filters combine: busiest thread of «ansiedad», titles only.
        JsonNode combined = jsonOf(getAs("/api/search?q=" + word + "&category=ansiedad&in=titles&order=replies",
                null).andExpect(status().isOk()));
        assertThat(threadIds(combined)).containsExactly(inAnxiety);

        // Unknown values are rejected instead of widening the search.
        getAs("/api/search?q=" + word + "&since=decade", null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("El periodo debe ser day, week, month o year."));
        getAs("/api/search?q=" + word + "&order=random", null).andExpect(status().isBadRequest());
        getAs("/api/search?q=" + word + "&in=everything", null).andExpect(status().isBadRequest());
        getAs("/api/search?q=" + word + "&category=no-existe", null).andExpect(status().isNotFound());

        // A member keeps her own reaction flags in filtered message results.
        String reader = registerNamed("searchreader");
        String readerToken = login(reader, PASSWORD);
        postAs("/api/posts/" + firstPostId(inHabits) + "/react", readerToken, "{\"type\":\"LIKE\"}")
                .andExpect(status().isOk());
        JsonNode asMember = jsonOf(getAs("/api/search?q=" + word + "&category=habitos&order=oldest", readerToken)
                .andExpect(status().isOk()));
        assertThat(asMember.path("posts").path("items").get(0).path("post").path("myReaction").asText())
                .isEqualTo("LIKE");
    }

    @Test
    void aQueryTooLongOrWithTooManyWordsIsRefusedBeforeTouchingTheIndex() throws Exception {
        String longQuery = "palabra".repeat(SearchService.MAX_QUERY_LENGTH / 7 + 1);
        getAs("/api/search?q=" + longQuery, null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("La búsqueda no puede superar los 200 caracteres."));

        StringBuilder manyWords = new StringBuilder();
        for (int i = 0; i <= SearchService.MAX_QUERY_TERMS; i++) {
            manyWords.append("voz").append(i).append('+');
        }
        getAs("/api/search?q=" + manyWords, null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("La búsqueda admite como mucho 12 palabras."));

        // The live dropdown stays silent instead of complaining.
        getAs("/api/search/quick?q=" + manyWords, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.threads").isEmpty());
        getAs("/api/search/quick?q=" + longQuery, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.threads").isEmpty());

        // Twelve words are still a search.
        getAs("/api/search?q=" + manyWords.substring(0, manyWords.lastIndexOf("voz")), null)
                .andExpect(status().isOk());
    }

    private static List<Long> threadIds(JsonNode results) {
        List<Long> ids = new ArrayList<>();
        results.path("threads").path("items").forEach(item -> ids.add(item.path("id").asLong()));
        return ids;
    }

    private long firstPostId(long threadId) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, null).andExpect(status().isOk()))
                .path("posts").path("items").get(0).path("id").asLong();
    }
}
