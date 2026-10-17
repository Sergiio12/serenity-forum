package com.serenity.forum.profilepost;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Profile wall comments, XenForo style: threaded under the post, likeable on
 * their own, with the "… likes this." username summary for post and comments.
 */
class WallCommentFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void membersCommentOnWallPostsAndCommentsGetTheirOwnLikes() throws Exception {
        String owner = registerNamed("dueno");
        String ownerToken = login(owner, "Serenidad123");
        String visitor = registerNamed("visitante");
        String visitorToken = login(visitor, "Serenidad123");

        long postId = jsonOf(postAs("/api/members/" + owner + "/wall", ownerToken,
                "{\"body\":\"Publicación raíz del muro\"}")).path("id").asLong();

        // A visitor comments; the owner sees it with the author card.
        var withComment = jsonOf(postAs("/api/profile-posts/" + postId + "/comments", visitorToken,
                "{\"body\":\"Primer comentario del hilo\"}").andExpect(status().isCreated()));
        var comments = withComment.path("comments");
        assertThat(comments).hasSize(1);
        assertThat(comments.get(0).path("author").path("username").asText()).isEqualTo(visitor);
        assertThat(comments.get(0).path("body").asText()).isEqualTo("Primer comentario del hilo");

        long commentId = comments.get(0).path("id").asLong();

        // Liking the comment: count, viewer flag and username summary.
        var liked = jsonOf(postAs("/api/profile-posts/comments/" + commentId + "/like", ownerToken, "{}")
                .andExpect(status().isOk()));
        assertThat(liked.path("likeCount").asLong()).isEqualTo(1);
        assertThat(liked.path("likedByMe").asBoolean()).isTrue();
        assertThat(liked.path("likesUsernames").toString()).contains(owner);

        // Toggling again removes the like.
        var unliked = jsonOf(postAs("/api/profile-posts/comments/" + commentId + "/like", ownerToken, "{}"));
        assertThat(unliked.path("likeCount").asLong()).isZero();

        // The post itself also exposes its liker usernames.
        postAs("/api/profile-posts/" + postId + "/like", visitorToken, "{}").andExpect(status().isOk());
        var wall = jsonOf(getAs("/api/members/" + owner + "/wall", visitorToken));
        var post = findPost(wall, postId);
        assertThat(post.path("likesUsernames").toString()).contains(visitor);
        assertThat(post.path("comments")).hasSize(1);

        // Empty comments are rejected by validation.
        postAs("/api/profile-posts/" + postId + "/comments", visitorToken, "{\"body\":\"\"}")
                .andExpect(status().isBadRequest());
    }

    private com.fasterxml.jackson.databind.JsonNode findPost(
            com.fasterxml.jackson.databind.JsonNode page, long postId) {
        for (var item : page.path("items")) {
            if (item.path("id").asLong() == postId) {
                return item;
            }
        }
        return null;
    }

    @Test
    void statusLineComesFromTheLatestWallPostOfTheOwner() throws Exception {
        String owner = registerNamed("estadousuario");
        String ownerToken = login(owner, "Serenidad123");
        String friend = registerNamed("amiguete");
        String friendToken = login(friend, "Serenidad123");

        // The owner follows the friend: from the friend's eyes, "follows you".
        postAs("/api/members/" + friend + "/follow", ownerToken, "{}").andExpect(status().isCreated());

        postAs("/api/members/" + owner + "/wall", ownerToken,
                "{\"body\":\"Estado de ánimo: sereno\"}").andExpect(status().isCreated());

        var profile = jsonOf(getAs("/api/members/" + owner, friendToken));
        assertThat(profile.path("status").path("message").asText()).isEqualTo("Estado de ánimo: sereno");
        assertThat(profile.path("followsYou").asBoolean()).isTrue();
        assertThat(profile.path("viewerFollows").asBoolean()).isFalse();

        // The owner viewing themselves: no followsYou noise.
        var own = jsonOf(getAs("/api/members/" + owner, ownerToken));
        assertThat(own.path("followsYou").asBoolean()).isFalse();
    }

    @Test
    void presencePingRecordsTheSectionBeingViewed() throws Exception {
        String member = registerNamed("navegante");
        String token = login(member, "Serenidad123");

        postAs("/api/presence/ping", token, "{\"section\":\"Viendo el foro de Ansiedad\"}")
                .andExpect(status().isNoContent());

        var profile = jsonOf(getAs("/api/members/" + member, token));
        assertThat(profile.path("lastSection").asText()).isEqualTo("Viendo el foro de Ansiedad");

        // Blank sections are rejected.
        postAs("/api/presence/ping", token, "{\"section\":\"\"}").andExpect(status().isBadRequest());
    }
}
