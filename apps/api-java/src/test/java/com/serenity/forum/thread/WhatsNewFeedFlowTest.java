package com.serenity.forum.thread;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The "what's new" feed and the search map their messages as the viewer sees
 * them. Before this, both were rendered for nobody: a signed-in member found
 * the messages of the people they ignore uncollapsed there, while the thread
 * page collapsed them. The feed also says whether a message opened its thread
 * or answered in it, which the client used to show as "replied in" for both.
 */
class WhatsNewFeedFlowTest extends BaseIntegrationTest {

    @Test
    @DisplayName("el feed distingue la apertura de la respuesta y marca a los ignorados solo para quien ignora")
    void feedIsRenderedForTheViewer() throws Exception {
        String author = registerNamed("feedautor");
        String authorToken = login(author, "Serenidad123");
        String reader = registerNamed("feedlector");
        String readerToken = login(reader, "Serenidad123");

        long threadId = createThread(authorToken, "desahogo", "Hilo para medir el feed de novedades",
                "Mensaje de apertura con contenido suficiente para publicarse");
        assertThat(threadId).as("hilo creado").isPositive();
        long openerId = jsonOf(getAs("/api/threads/" + threadId, null))
                .path("posts").path("items").get(0).path("id").asLong();
        long replyId = jsonOf(postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"Una respuesta del mismo autor con la palabra albaricoque dentro\"}"))
                .path("id").asLong();
        assertThat(replyId).as("respuesta publicada").isPositive();

        // Anonymous: both messages are in the feed, the opener flagged as such.
        Map<Long, JsonNode> guestFeed = feedById(null);
        assertThat(guestFeed).containsKeys(openerId, replyId);
        assertThat(guestFeed.get(openerId).path("openingPost").asBoolean()).isTrue();
        assertThat(guestFeed.get(replyId).path("openingPost").asBoolean()).isFalse();
        assertThat(guestFeed.get(openerId).path("threadKey").asText()).isNotBlank();
        assertThat(guestFeed.get(replyId).path("post").path("ignoredByViewer").asBoolean()).isFalse();

        // The reader ignores the author: the feed collapses the author for the reader only.
        mockMvc.perform(put("/api/members/" + author + "/ignore")
                        .header("Authorization", "Bearer " + readerToken))
                .andExpect(status().isNoContent());

        Map<Long, JsonNode> readerFeed = feedById(readerToken);
        assertThat(readerFeed.get(openerId).path("post").path("ignoredByViewer").asBoolean()).isTrue();
        assertThat(readerFeed.get(replyId).path("post").path("ignoredByViewer").asBoolean()).isTrue();
        assertThat(feedById(authorToken).get(replyId).path("post").path("ignoredByViewer").asBoolean()).isFalse();
        assertThat(feedById(null).get(replyId).path("post").path("ignoredByViewer").asBoolean()).isFalse();

        // The search maps its messages for the viewer the same way.
        JsonNode readerSearch = jsonOf(getAs("/api/search?q=albaricoque", readerToken));
        assertThat(readerSearch.path("posts").path("items")).isNotEmpty();
        assertThat(readerSearch.path("posts").path("items").get(0).path("post").path("ignoredByViewer").asBoolean())
                .isTrue();
        JsonNode guestSearch = jsonOf(getAs("/api/search?q=albaricoque", null));
        assertThat(guestSearch.path("posts").path("items").get(0).path("post").path("ignoredByViewer").asBoolean())
                .isFalse();
        JsonNode byAuthor = jsonOf(getAs("/api/search?author=" + author, readerToken));
        for (JsonNode item : byAuthor.path("posts").path("items")) {
            assertThat(item.path("post").path("ignoredByViewer").asBoolean()).isTrue();
        }
    }

    private Map<Long, JsonNode> feedById(String token) throws Exception {
        Map<Long, JsonNode> byId = new HashMap<>();
        for (JsonNode item : jsonOf(getAs("/api/whats-new?size=50", token)).path("items")) {
            byId.put(item.path("post").path("id").asLong(), item);
        }
        return byId;
    }
}
