package com.serenity.forum.post;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the XenForo style reactions: six kinds with a score,
 * switching, the per-member uniqueness fix, self-reaction rules, validation
 * and member signatures shown under messages.
 */
class ReactionFlowTest extends BaseIntegrationTest {

    @Test
    void scoresSwitchAndToggleWithoutTouchingOtherMembers() throws Exception {
        String author = registerNamed("rxauthor");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThread(authorToken, "autoestima", "Un hilo para reaccionar",
                "Publico esto para probar las reacciones del foro.");
        long postId = starterPostOf(threadId, authorToken);

        String first = registerNamed("rxfirst");
        String firstToken = login(first, "Serenidad123");
        String second = registerNamed("rxsecond");
        String secondToken = login(second, "Serenidad123");

        var love = jsonOf(postAs("/api/posts/" + postId + "/react", firstToken, "{\"type\":\"LOVE\"}"));
        assertThat(love.path("reactionScore").asInt()).isEqualTo(1);
        assertThat(love.path("myReaction").asText()).isEqualTo("LOVE");
        assertThat(love.path("reactions").get(0).path("type").asText()).isEqualTo("LOVE");
        assertThat(love.path("reactions").get(0).path("count").asLong()).isEqualTo(1);

        postAs("/api/posts/" + postId + "/react", secondToken, "{\"type\":\"ANGRY\"}").andExpect(status().isOk());

        var afterAngry = jsonOf(getAs("/api/threads/" + threadId, firstToken));
        var post = afterAngry.path("posts").path("items").get(0);
        assertThat(post.path("reactionScore").asInt()).isZero();

        var switched = jsonOf(postAs("/api/posts/" + postId + "/react", firstToken, "{\"type\":\"WOW\"}"));
        assertThat(switched.path("reactionScore").asInt()).isEqualTo(0);

        var unliked = jsonOf(postAs("/api/posts/" + postId + "/react", secondToken, "{\"type\":\"ANGRY\"}"));
        assertThat(unliked.path("myReaction").isNull()).isTrue();
        assertThat(unliked.path("reactionScore").asInt()).isEqualTo(1);

        var page = jsonOf(getAs("/api/threads/" + threadId, null));
        var rendered = page.path("posts").path("items").get(0);
        assertThat(rendered.path("myReaction").isNull()).isTrue();
        assertThat(rendered.path("reactions").get(0).path("type").asText()).isEqualTo("WOW");
    }

    @Test
    void rejectsSelfReactionsUnknownTypesAndShowsSignatures() throws Exception {
        String author = registerNamed("rxsigner");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThread(authorToken, "desahogo", "Firma bajo el mensaje",
                "Pruebo la firma del autor en el render.");
        long postId = starterPostOf(threadId, authorToken);

        postAs("/api/posts/" + postId + "/react", authorToken, "{\"type\":\"LIKE\"}")
                .andExpect(status().isForbidden());
        postAs("/api/posts/" + postId + "/react", authorToken, "{\"type\":\"GRINCH\"}")
                .andExpect(status().isBadRequest());

        putAs("/api/members/me", authorToken,
                "{\"bio\":\" Respirando \",\"location\":\"Cáceres\",\"signature\":\"Cada día una pequeña victoria 🌱\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.signature").value("Cada día una pequeña victoria 🌱"));

        var page = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(page.path("posts").path("items").get(0).path("authorSignature").asText())
                .isEqualTo("Cada día una pequeña victoria 🌱");
    }

    private long starterPostOf(long threadId, String token) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items").get(0).path("id").asLong();
    }
}
