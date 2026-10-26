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

    @Test
    void thanksRemovedAndGivenAgainRingTheBellOnce() throws Exception {
        String author = registerNamed("floodthanked");
        String authorToken = login(author, "Serenidad123");
        String thanker = login(registerNamed("floodthanker"), "Serenidad123");
        long threadId = createThread(authorToken, "ansiedad", "Hilo para medir las gracias repetidas",
                "Contenido del hilo para medir las gracias repetidas");
        long postId = jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").get(0)
                .path("id").asLong();

        for (int i = 0; i < 3; i++) {
            postAs("/api/posts/" + postId + "/thank", thanker, null).andExpect(status().isOk());
            postAs("/api/posts/" + postId + "/thank", thanker, null).andExpect(status().isOk());
        }
        postAs("/api/posts/" + postId + "/thank", thanker, null).andExpect(status().isOk());

        assertThat(unread(authorToken)).isEqualTo(1);
    }

    @Test
    void wallLikesToggledInALoopRingTheBellOnce() throws Exception {
        String owner = registerNamed("floodwallowner");
        String ownerToken = login(owner, "Serenidad123");
        String visitor = login(registerNamed("floodwallfan"), "Serenidad123");
        // The owner writes on their own wall: the like rings for the author of the words (S-96).
        long postId = jsonOf(postAs("/api/members/" + owner + "/wall", ownerToken,
                "{\"body\":\"Un saludo para medir los me gusta repetidos en el muro.\"}")).path("id").asLong();
        long comments = jsonOf(postAs("/api/profile-posts/" + postId + "/comments", visitor,
                "{\"body\":\"Gracias por escribir.\"}")).path("comments").size();
        assertThat(comments).isEqualTo(1);
        long afterWrite = unread(ownerToken); // the comment

        for (int i = 0; i < 3; i++) {
            postAs("/api/profile-posts/" + postId + "/like", visitor, null).andExpect(status().isOk());
            postAs("/api/profile-posts/" + postId + "/like", visitor, null).andExpect(status().isOk());
        }
        postAs("/api/profile-posts/" + postId + "/like", visitor, null).andExpect(status().isOk());

        assertThat(unread(ownerToken)).isEqualTo(afterWrite + 1);
    }

    private long unread(String token) throws Exception {
        return jsonOf(getAs("/api/notifications/unread-count", token)).path("count").asLong();
    }
}
