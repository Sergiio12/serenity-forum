package com.serenity.forum.post;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Independent thanks: a member may thank a message without replacing their
 * reaction, and pressing the same control again removes only the thanks.
 */
class ThanksFlowTest extends BaseIntegrationTest {

    @Test
    void thanksCoexistWithReactionsAndToggleTheirOwnCounter() throws Exception {
        String author = registerNamed("thanksauthor");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThread(authorToken, "autoestima", "Un hilo para dar las gracias",
                "Este mensaje permite comprobar que las gracias no cambian las reacciones.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, authorToken))
                .path("posts").path("items").get(0).path("id").asLong();

        String reader = registerNamed("thanksreader");
        String readerToken = login(reader, "Serenidad123");

        postAs("/api/posts/" + postId + "/react", readerToken, "{\"type\":\"LOVE\"}")
                .andExpect(status().isOk());
        var thanked = jsonOf(postAs("/api/posts/" + postId + "/thank", readerToken, "{}"));
        assertThat(thanked.path("thanksCount").asLong()).isEqualTo(1);
        assertThat(thanked.path("thankedByMe").asBoolean()).isTrue();
        var notification = jsonOf(getAs("/api/notifications", authorToken)).path("items").get(0);
        assertThat(notification.path("type").asText()).isEqualTo("THANK");
        assertThat(notification.path("postId").asLong()).isEqualTo(postId);

        var rendered = jsonOf(getAs("/api/threads/" + threadId, readerToken))
                .path("posts").path("items").get(0);
        assertThat(rendered.path("myReaction").asText()).isEqualTo("LOVE");
        assertThat(rendered.path("reactionScore").asInt()).isEqualTo(1);
        assertThat(rendered.path("thanksCount").asLong()).isEqualTo(1);
        assertThat(rendered.path("thankedByMe").asBoolean()).isTrue();

        var removed = jsonOf(postAs("/api/posts/" + postId + "/thank", readerToken, "{}"));
        assertThat(removed.path("thanksCount").asLong()).isZero();
        assertThat(removed.path("thankedByMe").asBoolean()).isFalse();

        var afterRemoval = jsonOf(getAs("/api/threads/" + threadId, readerToken))
                .path("posts").path("items").get(0);
        assertThat(afterRemoval.path("myReaction").asText()).isEqualTo("LOVE");
        assertThat(afterRemoval.path("thanksCount").asLong()).isZero();
    }

    @Test
    void cannotThankOwnMessage() throws Exception {
        String author = registerNamed("thanksself");
        String token = login(author, "Serenidad123");
        long threadId = createThread(token, "desahogo", "No gracias propias",
                "El autor no debe poder contar un agradecimiento sobre su propio mensaje.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, token))
                .path("posts").path("items").get(0).path("id").asLong();

        postAs("/api/posts/" + postId + "/thank", token, "{}")
                .andExpect(status().isForbidden());
    }
}
