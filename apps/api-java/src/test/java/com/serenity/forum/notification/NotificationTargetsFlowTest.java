package com.serenity.forum.notification;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The wall owner survives in social notices, and detail is private to the recipient. */
class NotificationTargetsFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Test
    void wallPostsCommentsLikesAndMentionsPointToTheActualWall() throws Exception {
        String owner = registerNamed("muro");
        String author = registerNamed("escribe");
        String commenter = registerNamed("comenta");
        String mentioned = registerNamed("mencion");
        String ownerToken = login(owner, PASSWORD);
        String authorToken = login(author, PASSWORD);
        String commenterToken = login(commenter, PASSWORD);
        String mentionedToken = login(mentioned, PASSWORD);

        JsonNode post = jsonOf(postAs("/api/members/" + owner + "/wall", authorToken,
                "{\"body\":\"Hola @" + mentioned + " en este muro\"}").andExpect(status().isCreated()));
        long postId = post.path("id").asLong();
        assertTarget(ownerToken, "PROFILE_POST", owner);
        assertTarget(mentionedToken, "MENTION", owner);

        JsonNode withComment = jsonOf(postAs("/api/profile-posts/" + postId + "/comments", commenterToken,
                "{\"body\":\"Gracias @" + mentioned + " por estar\"}").andExpect(status().isCreated()));
        long commentId = withComment.path("comments").get(0).path("id").asLong();
        assertTarget(authorToken, "PROFILE_REPLY", owner);
        assertTarget(mentionedToken, "MENTION", owner);

        postAs("/api/profile-posts/" + postId + "/like", ownerToken, "{}").andExpect(status().isOk());
        assertTarget(authorToken, "LIKE", owner);
        postAs("/api/profile-posts/comments/" + commentId + "/like", ownerToken, "{}")
                .andExpect(status().isOk());
        assertTarget(commenterToken, "LIKE", owner);
    }

    @Test
    void aReportVerdictOpensItsWallOrTheReportedThreadMessage() throws Exception {
        String owner = registerNamed("denunciado");
        String reporter = registerNamed("denunciante");
        String ownerToken = login(owner, PASSWORD);
        String reporterToken = login(reporter, PASSWORD);
        String staffToken = login("EquipoSerenidad", "Serenidad2026");
        long wallId = jsonOf(postAs("/api/members/" + owner + "/wall", ownerToken,
                "{\"body\":\"Una publicación para revisar.\"}").andExpect(status().isCreated()))
                .path("id").asLong();
        long wallReport = jsonOf(postAs("/api/reports", reporterToken,
                "{\"profilePostId\":" + wallId + ",\"reason\":\"Revisar\",\"category\":\"SPAM\"}")
                .andExpect(status().isCreated())).path("id").asLong();
        postAs("/api/reports/" + wallReport + "/dismiss", staffToken, "{\"note\":\"Revisado\"}")
                .andExpect(status().isOk());
        assertTarget(reporterToken, "REPORT_CLOSED", owner);

        long threadId = createThread(ownerToken, "ansiedad", "Un hilo para revisar", "Mensaje del hilo.");
        JsonNode thread = jsonOf(getAs("/api/threads/" + threadId, reporterToken).andExpect(status().isOk()));
        long postId = thread.path("posts").path("items").get(0).path("id").asLong();
        long threadReport = jsonOf(postAs("/api/reports", reporterToken,
                "{\"postId\":" + postId + ",\"reason\":\"Revisar\",\"category\":\"SPAM\"}")
                .andExpect(status().isCreated())).path("id").asLong();
        postAs("/api/reports/" + threadReport + "/dismiss", staffToken, "{\"note\":\"Revisado\"}")
                .andExpect(status().isOk());
        JsonNode verdict = findType(reporterToken, "REPORT_CLOSED");
        assertThat(verdict.path("threadId").asLong()).isEqualTo(threadId);
        assertThat(verdict.path("postId").asLong()).isEqualTo(postId);
        assertThat(verdict.path("postKey").asText()).isNotBlank();
        assertThat(verdict.path("actorUsername").isNull()).isTrue();
    }

    @Test
    void detailBelongsOnlyToTheRecipientAndDisappearsAfterDeletion() throws Exception {
        String owner = registerNamed("destino");
        String follower = registerNamed("sigue");
        String ownerToken = login(owner, PASSWORD);
        String followerToken = login(follower, PASSWORD);
        postAs("/api/members/" + owner + "/follow", followerToken, "{}").andExpect(status().isCreated());
        JsonNode follow = findType(ownerToken, "FOLLOW");
        long id = follow.path("id").asLong();

        JsonNode detail = jsonOf(getAs("/api/notifications/" + id, ownerToken).andExpect(status().isOk()));
        assertThat(detail.path("id").asLong()).isEqualTo(id);
        assertThat(detail.path("actorUsername").asText()).isEqualTo(follower);
        getAs("/api/notifications/" + id, followerToken).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/notifications/" + id)).andExpect(status().isUnauthorized());
        deleteAs("/api/notifications/" + id, ownerToken).andExpect(status().isNoContent());
        getAs("/api/notifications/" + id, ownerToken).andExpect(status().isNotFound());
    }

    private void assertTarget(String token, String type, String expectedOwner) throws Exception {
        assertThat(findType(token, type).path("targetProfileUsername").asText()).isEqualTo(expectedOwner);
    }

    private JsonNode findType(String token, String type) throws Exception {
        JsonNode items = jsonOf(getAs("/api/notifications?size=50", token).andExpect(status().isOk())).path("items");
        for (JsonNode item : items) {
            if (type.equals(item.path("type").asText())) {
                return item;
            }
        }
        throw new AssertionError("Missing notification " + type + " in " + items);
    }
}
