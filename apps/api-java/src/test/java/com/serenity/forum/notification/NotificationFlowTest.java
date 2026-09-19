package com.serenity.forum.notification;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the in-app notification system: replies to watched
 * threads, likes, sanctions, report outcomes and the read markers.
 */
class NotificationFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void repliesReachWatchersAndTheAuthor() throws Exception {
        String author = registerNamed("watched");
        String authorToken = login(author, "Password123");
        String watcher = registerNamed("watcher");
        String watcherToken = login(watcher, "Password123");

        long threadId = createThread(authorToken, "ansiedad", "Hilo vigilado con notificaciones",
                "El autor y un vigilante deberían recibir notificaciones");
        postAs("/api/threads/" + threadId + "/watch", watcherToken, null).andExpect(status().isOk());

        String replier = registerNamed("replier");
        String replierToken = login(replier, "Password123");
        postAs("/api/threads/" + threadId + "/posts", replierToken, "{\"content\":\"respuesta notificada\"}")
                .andExpect(status().isCreated());

        long authorUnread = unreadCount(authorToken);
        assertThat(authorUnread).isGreaterThanOrEqualTo(1);
        var notifications = jsonOf(getAs("/api/notifications", authorToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("REPLY");
        assertThat(notifications.path("items").get(0).path("actorUsername").asText()).isEqualTo(replier);

        long watcherUnread = unreadCount(watcherToken);
        assertThat(watcherUnread).isGreaterThanOrEqualTo(1);

        long replierUnread = unreadCount(replierToken);
        assertThat(replierUnread).isZero();
    }

    @Test
    void likesNotifyThePostAuthor() throws Exception {
        String author = registerNamed("liked");
        String authorToken = login(author, "Password123");

        long threadId = createThread(authorToken, "habitos", "Hilo para recibir me gusta",
                "Contenido que recibirá un me gusta");
        long postId = firstPostId(threadId);

        String liker = registerNamed("liker");
        String likerToken = login(liker, "Password123");
        postAs("/api/posts/" + postId + "/react", likerToken, "{\"type\":\"LIKE\"}").andExpect(status().isOk());

        var notifications = jsonOf(getAs("/api/notifications", authorToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("LIKE");
        assertThat(notifications.path("items").get(0).path("threadId").asLong()).isEqualTo(threadId);
    }

    @Test
    void sanctionsAndReportsNotifyTheAffectedMember() throws Exception {
        String member = registerNamed("sanctioned");
        String memberToken = login(member, "Password123");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + member + "/mute", staff, "{\"hours\":2,\"reason\":\"humo\"}")
                .andExpect(status().isNoContent());
        postAs("/api/moderation/users/" + member + "/unmute", staff, null).andExpect(status().isNoContent());

        var notifications = jsonOf(getAs("/api/notifications", memberToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("SANCTION_LIFTED");
        assertThat(notifications.path("items").get(1).path("type").asText()).isEqualTo("SANCTION");
    }

    @Test
    void readMarkersWorkPerNotificationAndGlobally() throws Exception {
        String member = registerNamed("marker");
        String memberToken = login(member, "Password123");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + member + "/mute", staff, "{\"hours\":1,\"reason\":\"marca\"}")
                .andExpect(status().isNoContent());
        postAs("/api/moderation/users/" + member + "/unmute", staff, null).andExpect(status().isNoContent());
        assertThat(unreadCount(memberToken)).isEqualTo(2);

        var first = jsonOf(getAs("/api/notifications", memberToken)).path("items").get(0);
        long firstId = first.path("id").asLong();
        mockMvc.perform(post("/api/notifications/" + firstId + "/read")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isOk());
        assertThat(unreadCount(memberToken)).isEqualTo(1);

        mockMvc.perform(post("/api/notifications/read-all")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isNoContent());
        assertThat(unreadCount(memberToken)).isZero();

        String outsider = registerNamed("outsider");
        String outsiderToken = login(outsider, "Password123");
        mockMvc.perform(post("/api/notifications/" + firstId + "/read")
                        .header("Authorization", "Bearer " + outsiderToken))
                .andExpect(status().isForbidden());
    }

    // ---- helpers -------------------------------------------------------

    private long unreadCount(String token) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/notifications/unread-count")
                        .header("Authorization", "Bearer " + token))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("count").asLong();
    }

    private long firstPostId(long threadId) throws Exception {
        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        return detail.path("posts").path("items").get(0).path("id").asLong();
    }

    private String demoToken(String username) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + username + "\",\"password\":\"" + DEMO_PASSWORD + "\"}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }


    @Test
    void pageSizesAreCappedAtTheSharedCeiling() throws Exception {
        String member = registerNamed("tamanopagina");
        String memberToken = login(member, "Password123");

        var oversized = jsonOf(getAs("/api/notifications?size=9999", memberToken));
        assertThat(oversized.path("size").asInt()).isEqualTo(100);

        var negativePage = jsonOf(getAs("/api/notifications?page=-4", memberToken));
        assertThat(negativePage.path("page").asInt()).isZero();
    }
}
