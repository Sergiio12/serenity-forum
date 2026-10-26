package com.serenity.forum.security;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Reactions and follows ring another member's bell. Undoing and redoing them
 * must not ring it again: the bell (and the phone behind it) is otherwise a
 * harassment device that no budget alone can silence (S-78).
 */
class SocialFloodTest extends BaseIntegrationTest {

    @Test
    void aReactionRemovedAndPutBackRingsTheBellOnce() throws Exception {
        String author = registerNamed("floodauthor");
        String authorToken = login(author, "Serenidad123");
        String reactor = login(registerNamed("floodreactor"), "Serenidad123");
        long threadId = createThread(authorToken, "ansiedad", "Hilo para medir las reacciones repetidas",
                "Contenido del hilo para medir las reacciones repetidas");
        long postId = jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").get(0)
                .path("id").asLong();

        for (int i = 0; i < 3; i++) {
            postAs("/api/posts/" + postId + "/react", reactor, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
            postAs("/api/posts/" + postId + "/react", reactor, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
        }
        postAs("/api/posts/" + postId + "/react", reactor, "{\"type\":\"LOVE\"}").andExpect(status().isOk());

        assertThat(unread(authorToken)).isEqualTo(1);
    }

    @Test
    void aFollowUndoneAndRedoneRingsTheBellOnce() throws Exception {
        String followed = registerNamed("floodfollowed");
        String followedToken = login(followed, "Serenidad123");
        String follower = login(registerNamed("floodfollower"), "Serenidad123");

        for (int i = 0; i < 3; i++) {
            postAs("/api/members/" + followed + "/follow", follower, null).andExpect(status().isCreated());
            deleteAs("/api/members/" + followed + "/follow", follower).andExpect(status().isNoContent());
        }
        postAs("/api/members/" + followed + "/follow", follower, null).andExpect(status().isCreated());

        assertThat(unread(followedToken)).isEqualTo(1);
    }

    private long unread(String token) throws Exception {
        return jsonOf(getAs("/api/notifications/unread-count", token)).path("count").asLong();
    }
}
