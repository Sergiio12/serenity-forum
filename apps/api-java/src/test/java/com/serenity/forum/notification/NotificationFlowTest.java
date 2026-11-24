package com.serenity.forum.notification;

import com.serenity.forum.mention.MentionService;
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
        String authorToken = login(author, "Serenidad123");
        String watcher = registerNamed("watcher");
        String watcherToken = login(watcher, "Serenidad123");

        long threadId = createThread(authorToken, "ansiedad", "Hilo vigilado con notificaciones",
                "El autor y un vigilante deberían recibir notificaciones");
        postAs("/api/threads/" + threadId + "/watch", watcherToken, null).andExpect(status().isOk());

        String replier = registerNamed("replier");
        String replierToken = login(replier, "Serenidad123");
        postAs("/api/threads/" + threadId + "/posts", replierToken, "{\"content\":\"respuesta notificada\"}")
                .andExpect(status().isCreated());

        long authorUnread = unreadCount(authorToken);
        assertThat(authorUnread).isGreaterThanOrEqualTo(1);
        var notifications = jsonOf(getAs("/api/notifications", authorToken));
        var reply = notifications.path("items").get(0);
        assertThat(reply.path("type").asText()).isEqualTo("REPLY");
        assertThat(reply.path("actorUsername").asText()).isEqualTo(replier);
        // the notification names the reply itself, so the bell can open its page
        var lastPost = lastPostOf(threadId);
        assertThat(reply.path("postId").asLong()).isEqualTo(lastPost.path("id").asLong());
        assertThat(reply.path("postKey").asText()).isEqualTo(lastPost.path("publicKey").asText());
        assertThat(reply.path("threadKey").asText()).isNotBlank();

        long watcherUnread = unreadCount(watcherToken);
        assertThat(watcherUnread).isGreaterThanOrEqualTo(1);

        long replierUnread = unreadCount(replierToken);
        assertThat(replierUnread).isZero();
    }

    @Test
    void likesNotifyThePostAuthor() throws Exception {
        String author = registerNamed("liked");
        String authorToken = login(author, "Serenidad123");

        long threadId = createThread(authorToken, "habitos", "Hilo para recibir me gusta",
                "Contenido que recibirá un me gusta");
        long postId = firstPostId(threadId);

        String liker = registerNamed("liker");
        String likerToken = login(liker, "Serenidad123");
        postAs("/api/posts/" + postId + "/react", likerToken, "{\"type\":\"LIKE\"}").andExpect(status().isOk());

        var notifications = jsonOf(getAs("/api/notifications", authorToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("LIKE");
        assertThat(notifications.path("items").get(0).path("threadId").asLong()).isEqualTo(threadId);
        assertThat(notifications.path("items").get(0).path("postId").asLong()).isEqualTo(postId);
        // The reaction name is quoted so the sentence reads naturally in the bell.
        assertThat(notifications.path("items").get(0).path("message").asText())
                .isEqualTo(liker + " reaccionó con «Me gusta» a tu mensaje en «Hilo para recibir me gusta».");
    }

    @Test
    void aMentionPointsAtTheMessageAndAMovedOnEventDoesNot() throws Exception {
        String mentioned = registerNamed("citado");
        String mentionedToken = login(mentioned, "Serenidad123");
        String writer = registerNamed("citador");
        String writerToken = login(writer, "Serenidad123");

        long threadId = createThread(writerToken, "habitos", "Hilo con una mención",
                "Apertura sin menciones");
        postAs("/api/threads/" + threadId + "/posts", writerToken,
                "{\"content\":\"Hola @" + mentioned + ", esto va por ti\"}").andExpect(status().isCreated());

        var mention = jsonOf(getAs("/api/notifications", mentionedToken)).path("items").get(0);
        assertThat(mention.path("type").asText()).isEqualTo("MENTION");
        assertThat(mention.path("postId").asLong()).isEqualTo(lastPostOf(threadId).path("id").asLong());

        // One message rings ten bells at most (S-114): the first ten names in
        // order of appearance are notified, the rest stay as text.
        StringBuilder crowd = new StringBuilder("Convoco a todo el mundo:");
        String[] called = new String[MentionService.MAX_MENTIONS_PER_MESSAGE + 2];
        for (int i = 0; i < called.length; i++) {
            called[i] = registerNamed("multitud" + i);
            crowd.append(" @").append(called[i]);
        }
        postAs("/api/threads/" + threadId + "/posts", writerToken,
                "{\"content\":\"" + crowd + "\"}").andExpect(status().isCreated());
        for (int i = 0; i < called.length; i++) {
            long bells = jsonOf(getAs("/api/notifications", login(called[i], "Serenidad123")))
                    .path("totalElements").asLong();
            assertThat(bells).as("member " + i + " of the crowd")
                    .isEqualTo(i < MentionService.MAX_MENTIONS_PER_MESSAGE ? 1 : 0);
        }

        // a follow happens nowhere in particular: no message, no thread
        postAs("/api/members/" + writer + "/follow", mentionedToken, null).andExpect(status().isCreated());
        var follow = jsonOf(getAs("/api/notifications", writerToken)).path("items").get(0);
        assertThat(follow.path("type").asText()).isEqualTo("FOLLOW");
        assertThat(follow.path("postId").isNull()).isTrue();
        assertThat(follow.path("postKey").isNull()).isTrue();
    }

    @Test
    void aNotificationOutlivesItsMessageWithoutAKey() throws Exception {
        String author = registerNamed("borrado");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThread(authorToken, "habitos", "Hilo cuya respuesta se borra",
                "Apertura del hilo cuya respuesta se borra");
        String replier = registerNamed("borrador");
        String replierToken = login(replier, "Serenidad123");
        var reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", replierToken,
                "{\"content\":\"Respuesta que luego se borra\"}").andExpect(status().isCreated()));
        long replyId = reply.path("id").asLong();

        deleteAs("/api/posts/" + replyId, replierToken).andExpect(status().isNoContent());

        var notification = jsonOf(getAs("/api/notifications", authorToken)).path("items").get(0);
        assertThat(notification.path("type").asText()).isEqualTo("REPLY");
        assertThat(notification.path("postId").asLong()).isEqualTo(replyId);
        // no key for a message that is gone: the client opens the thread from the start
        assertThat(notification.path("postKey").isNull()).isTrue();
    }

    @Test
    void sanctionsAndReportsNotifyTheAffectedMember() throws Exception {
        String member = registerNamed("sanctioned");
        String memberToken = login(member, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + member + "/mute", staff, "{\"hours\":2,\"reason\":\"humo\"}")
                .andExpect(status().isNoContent());
        postAs("/api/moderation/users/" + member + "/unmute", staff, null).andExpect(status().isNoContent());

        var notifications = jsonOf(getAs("/api/notifications", memberToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("SANCTION_LIFTED");
        assertThat(notifications.path("items").get(1).path("type").asText()).isEqualTo("SANCTION");
        // Neither notice names the moderator: the team signs them (S-36).
        assertThat(notifications.path("items").get(0).path("actorUsername").isNull()).isTrue();
        assertThat(notifications.path("items").get(1).path("actorUsername").isNull()).isTrue();
    }

    @Test
    void teamNoticesCarryNoNameAndNoIgnoreHoldsThemBack() throws Exception {
        String reporter = registerNamed("quejosa");
        String reporterToken = login(reporter, "Serenidad123");
        String author = registerNamed("autora");
        String authorToken = login(author, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");
        String admin = demoToken("admin");

        // A report verdict reaches the reporter without the handler's name.
        long threadId = createThread(authorToken, "ansiedad", "Hilo denunciable", "Texto cualquiera");
        long reportId = jsonOf(postAs("/api/reports", reporterToken,
                "{\"postId\":" + firstPostId(threadId) + ",\"reason\":\"spam\",\"category\":\"SPAM\"}")
                .andExpect(status().isCreated())).path("id").asLong();
        postAs("/api/reports/" + reportId + "/dismiss", staff, "{\"note\":\"no lo es\"}").andExpect(status().isOk());
        var verdict = jsonOf(getAs("/api/notifications", reporterToken)).path("items").get(0);
        assertThat(verdict.path("type").asText()).isEqualTo("REPORT_CLOSED");
        assertThat(verdict.path("actorUsername").isNull()).isTrue();
        assertThat(verdict.path("message").asText()).doesNotContain("EquipoSerenidad");

        // A member who ignores a delegated moderator still receives the sanction.
        String delegate = registerNamed("delegado");
        putAs("/api/admin/users/" + delegate + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.bans\",\"allowed\":true}]}").andExpect(status().isOk());
        putAs("/api/members/" + delegate + "/ignore", authorToken, "{}").andExpect(status().isNoContent());
        long before = unreadCount(authorToken);
        postAs("/api/moderation/users/" + author + "/mute", login(delegate, "Serenidad123"),
                "{\"hours\":1,\"reason\":\"prueba\"}").andExpect(status().isNoContent());
        assertThat(unreadCount(authorToken)).isEqualTo(before + 1);
        var sanction = jsonOf(getAs("/api/notifications", authorToken)).path("items").get(0);
        assertThat(sanction.path("type").asText()).isEqualTo("SANCTION");
        assertThat(sanction.path("actorUsername").isNull()).isTrue();
    }

    @Test
    void readMarkersWorkPerNotificationAndGlobally() throws Exception {
        String member = registerNamed("marker");
        String memberToken = login(member, "Serenidad123");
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

        // `unread=true` lists what is left to read; the plain list keeps everything.
        var pending = jsonOf(getAs("/api/notifications?unread=true", memberToken));
        assertThat(pending.path("totalElements").asInt()).isEqualTo(1);
        assertThat(pending.path("items").get(0).path("id").asLong()).isNotEqualTo(firstId);
        assertThat(pending.path("items").get(0).path("read").asBoolean()).isFalse();
        assertThat(jsonOf(getAs("/api/notifications", memberToken)).path("totalElements").asInt()).isEqualTo(2);

        mockMvc.perform(post("/api/notifications/read-all")
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isNoContent());
        assertThat(unreadCount(memberToken)).isZero();
        assertThat(jsonOf(getAs("/api/notifications?unread=true", memberToken)).path("totalElements").asInt())
                .isZero();

        String outsider = registerNamed("outsider");
        String outsiderToken = login(outsider, "Serenidad123");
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

    private com.fasterxml.jackson.databind.JsonNode lastPostOf(long threadId) throws Exception {
        var items = jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items");
        return items.get(items.size() - 1);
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
        String memberToken = login(member, "Serenidad123");

        var oversized = jsonOf(getAs("/api/notifications?size=9999", memberToken));
        assertThat(oversized.path("size").asInt()).isEqualTo(100);

        var negativePage = jsonOf(getAs("/api/notifications?page=-4", memberToken));
        assertThat(negativePage.path("page").asInt()).isZero();
    }
}
