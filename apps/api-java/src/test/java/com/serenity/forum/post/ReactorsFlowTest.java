package com.serenity.forum.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * «Who reacted»: the members behind the reaction counters of a message.
 */
class ReactorsFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Test
    void theMembersBehindTheCountersAreListedByKindLatestFirst() throws Exception {
        String author = registerNamed("reactauthor");
        String authorToken = login(author, PASSWORD);
        String first = registerNamed("reactfirst");
        String firstToken = login(first, PASSWORD);
        String second = registerNamed("reactsecond");
        String secondToken = login(second, PASSWORD);
        String third = registerNamed("reactthird");
        String thirdToken = login(third, PASSWORD);

        long threadId = createThread(authorToken, "habitos", "Un mensaje con reacciones",
                "Contenido del mensaje que va a recibir varias reacciones.");
        JsonNode thread = jsonOf(getAs("/api/threads/" + threadId, null));
        long postId = thread.path("posts").path("items").get(0).path("id").asLong();
        String postKey = thread.path("posts").path("items").get(0).path("publicKey").asText();

        // Nobody yet: an empty list, not an error.
        getAs("/api/posts/" + postId + "/reactions", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.groups").isEmpty());

        postAs("/api/posts/" + postId + "/react", firstToken, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
        postAs("/api/posts/" + postId + "/react", secondToken, "{\"type\":\"LOVE\"}").andExpect(status().isOk());
        postAs("/api/posts/" + postId + "/react", thirdToken, "{\"type\":\"LIKE\"}").andExpect(status().isOk());

        JsonNode reactors = jsonOf(getAs("/api/posts/" + postKey + "/reactions", null).andExpect(status().isOk()));
        assertThat(reactors.path("total").asLong()).isEqualTo(3);
        assertThat(reactors.path("groups")).hasSize(2);
        JsonNode likes = reactors.path("groups").get(0);
        assertThat(likes.path("type").asText()).isEqualTo("LIKE");
        assertThat(likes.path("label").asText()).isEqualTo("Me gusta");
        assertThat(likes.path("count").asLong()).isEqualTo(2);
        assertThat(likes.path("members").get(0).path("member").path("username").asText()).isEqualTo(third);
        assertThat(likes.path("members").get(1).path("member").path("username").asText()).isEqualTo(first);
        assertThat(likes.path("members").get(0).path("reactedAt").asText()).isNotBlank();
        JsonNode loves = reactors.path("groups").get(1);
        assertThat(loves.path("type").asText()).isEqualTo("LOVE");
        assertThat(loves.path("members").get(0).path("member").path("username").asText()).isEqualTo(second);

        // Switching a reaction moves the member between groups; removing it takes her out.
        postAs("/api/posts/" + postId + "/react", firstToken, "{\"type\":\"LOVE\"}").andExpect(status().isOk());
        postAs("/api/posts/" + postId + "/react", thirdToken, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
        JsonNode after = jsonOf(getAs("/api/posts/" + postId + "/reactions", firstToken).andExpect(status().isOk()));
        assertThat(after.path("total").asLong()).isEqualTo(2);
        assertThat(after.path("groups")).hasSize(1);
        assertThat(after.path("groups").get(0).path("type").asText()).isEqualTo("LOVE");
        assertThat(after.path("groups").get(0).path("count").asLong()).isEqualTo(2);

        getAs("/api/posts/999999/reactions", null).andExpect(status().isNotFound());
    }
}
