package com.serenity.forum.conversation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for private conversations: inbox delivery, unread
 * counters, notifications, privacy between members and moderation rules.
 */
class ConversationFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void deliversRepliesAndTracksUnreadAcrossTheInbox() throws Exception {
        String author = registerNamed("dmwriter");
        String authorToken = login(author, "Serenidad123");
        String friend = registerNamed("dmfriend");
        String friendToken = login(friend, "Serenidad123");

        var created = jsonOf(postAs("/api/conversations", authorToken, """
                {"title":"Plan para caminar juntos","recipients":["%s"],
                 "message":"¿Te apuntas a caminar mañana por el parque?"}""".formatted(friend)));
        long conversationId = created.path("id").asLong();
        assertThat(created.path("title").asText()).isEqualTo("Plan para caminar juntos");
        assertThat(created.path("participants")).hasSize(2);
        assertThat(created.path("messages")).hasSize(1);

        var friendInbox = jsonOf(getAs("/api/conversations", friendToken));
        assertThat(friendInbox.path("items").get(0).path("id").asLong()).isEqualTo(conversationId);
        assertThat(friendInbox.path("items").get(0).path("unread").asLong()).isEqualTo(1);
        assertThat(friendInbox.path("items").get(0).path("lastMessage").path("authorUsername").asText())
                .isEqualTo(author);
        assertThat(jsonOf(getAs("/api/conversations/unread-count", friendToken)).path("count").asLong()).isEqualTo(1);

        var notifications = jsonOf(getAs("/api/notifications", friendToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("MESSAGE");

        var reply = jsonOf(postAs("/api/conversations/" + conversationId + "/messages", friendToken,
                "{\"body\":\"¡Me apunto! A las diez en la entrada principal.\"}"));
        assertThat(reply.path("author").path("username").asText()).isEqualTo(friend);

        assertThat(jsonOf(getAs("/api/conversations/unread-count", authorToken)).path("count").asLong()).isEqualTo(1);
        postAs("/api/conversations/" + conversationId + "/read", authorToken, null);
        assertThat(jsonOf(getAs("/api/conversations/unread-count", authorToken)).path("count").asLong()).isZero();

        var detail = jsonOf(getAs("/api/conversations/" + conversationId, authorToken));
        assertThat(detail.path("messages")).hasSize(2);
    }

    @Test
    void aLongHistoryOpensOnItsNewestMessagesAndReportsItsFullSize() throws Exception {
        String host = registerNamed("dmlonghost");
        String hostToken = login(host, "Serenidad123");
        String guest = registerNamed("dmlongguest");

        long conversationId = jsonOf(postAs("/api/conversations", hostToken, """
                {"title":"Diario compartido","recipients":["%s"],"message":"Mensaje 0"}""".formatted(guest)))
                .path("id").asLong();
        // 200 replies on top of the opening one: 201 messages, one past the window.
        for (int i = 1; i <= 200; i++) {
            postAs("/api/conversations/" + conversationId + "/messages", hostToken,
                    "{\"body\":\"Mensaje " + i + "\"}").andExpect(status().isOk());
        }

        var detail = jsonOf(getAs("/api/conversations/" + conversationId, hostToken));
        assertThat(detail.path("messageCount").asLong()).isEqualTo(201);
        assertThat(detail.path("messages")).hasSize(200);
        // Oldest first inside the window, and the window ends on the newest message.
        assertThat(detail.path("messages").get(0).path("body").asText()).isEqualTo("Mensaje 1");
        assertThat(detail.path("messages").get(199).path("body").asText()).isEqualTo("Mensaje 200");

        // The history endpoint is capped even when a client asks for an enormous page.
        var older = jsonOf(getAs("/api/conversations/" + conversationId + "/messages?before="
                + Long.MAX_VALUE + "&size=10000", hostToken));
        assertThat(older.path("messages")).hasSize(100);
        assertThat(older.path("hasMore").asBoolean()).isTrue();

        var fresh = jsonOf(postAs("/api/conversations", hostToken, """
                {"title":"Nota corta","recipients":["%s"],"message":"Solo una"}""".formatted(guest)));
        assertThat(fresh.path("messageCount").asLong()).isEqualTo(1);
    }

    @Test
    void keepsConversationsPrivateToTheirParticipants() throws Exception {
        String host = registerNamed("dmhost");
        String hostToken = login(host, "Serenidad123");
        String guest = registerNamed("dmguest");
        String guestToken = login(guest, "Serenidad123");
        String outsider = registerNamed("dmoutsider");
        String outsiderToken = login(outsider, "Serenidad123");

        var created = jsonOf(postAs("/api/conversations", hostToken, """
                {"title":"Charla privada","recipients":["%s"],"message":"Solo para nosotros dos."}"""
                .formatted(guest)));
        long conversationId = created.path("id").asLong();

        getAs("/api/conversations/" + conversationId, outsiderToken).andExpect(status().isNotFound());
        postAs("/api/conversations/" + conversationId + "/messages", outsiderToken,
                "{\"body\":\"Me he colado\"}").andExpect(status().isNotFound());

        var outsiderInbox = jsonOf(getAs("/api/conversations", outsiderToken));
        assertThat(outsiderInbox.path("items").size()).isZero();

        postAs("/api/conversations", hostToken,
                "{\"title\":\"Auto charla\",\"recipients\":[\"" + host + "\"],\"message\":\"hola\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/conversations", hostToken,
                "{\"title\":\"Fantasma\",\"recipients\":[\"nadie-existe\"],\"message\":\"hola\"}")
                .andExpect(status().isNotFound());

        getAs("/api/conversations/" + conversationId, guestToken).andExpect(status().isOk());
        getAs("/api/conversations/" + conversationId, hostToken).andExpect(status().isOk());
    }

    @Test
    void silenceBlocksPrivateMessagesAndStaffAuditsTheHistory() throws Exception {
        String member = registerNamed("dmmember");
        String memberToken = login(member, "Serenidad123");
        String peer = registerNamed("dmpeer");
        String staff = demoToken("EquipoSerenidad");

        var created = jsonOf(postAs("/api/conversations", memberToken, """
                {"title":"Consulta rápida","recipients":["%s"],"message":"¿Vienes al grupo de apoyo?"}"""
                .formatted(peer)));
        long conversationId = created.path("id").asLong();

        postAs("/api/moderation/users/" + member + "/mute", staff, "{\"hours\":1,\"reason\":\"Faltas de respeto\"}")
                .andExpect(status().isNoContent());

        postAs("/api/conversations/" + conversationId + "/messages", memberToken,
                "{\"body\":\"otro mensaje\"}").andExpect(status().isForbidden());
        postAs("/api/conversations", memberToken,
                "{\"title\":\"Nueva conversación\",\"recipients\":[\"" + peer + "\"],\"message\":\"hola\"}")
                .andExpect(status().isForbidden());

        var history = jsonOf(getAs("/api/moderation/users/" + member + "/history", staff));
        assertThat(history.get(0).path("action").asText()).isEqualTo("MUTE");

        putAs("/api/members/me", memberToken,
                "{\"bio\":\"Aprendiendo a respirar\",\"location\":\"Extremadura\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.location").value("Extremadura"));
        var profile = jsonOf(getAs("/api/members/" + member, null));
        assertThat(profile.path("location").asText()).isEqualTo("Extremadura");
        assertThat(profile.path("member").path("lastSeenAt").isNull()).isFalse();

        leaveAndStillReadHistory(memberToken, conversationId);
    }

    private void leaveAndStillReadHistory(String memberToken, long conversationId) throws Exception {
        postAs("/api/conversations/" + conversationId + "/leave", memberToken, null)
                .andExpect(status().isNoContent());
        postAs("/api/conversations/" + conversationId + "/messages", memberToken,
                "{\"body\":\"¿sigue esto abierto?\"}").andExpect(status().isForbidden());
        getAs("/api/conversations/" + conversationId, memberToken).andExpect(status().isOk());
    }

    @Test
    void whoeverLeavesKeepsTheHistoryButNotWhatIsSaidAfterwards() throws Exception {
        String leaver = registerNamed("dmleaver");
        String leaverToken = login(leaver, "Serenidad123");
        String stayer = registerNamed("dmstayer");
        String stayerToken = login(stayer, "Serenidad123");

        long conversationId = jsonOf(postAs("/api/conversations", leaverToken, """
                {"title":"Antes de irme","recipients":["%s"],"message":"Hasta aquí llego, cuidaos."}"""
                .formatted(stayer))).path("id").asLong();
        postAs("/api/conversations/" + conversationId + "/leave", leaverToken, null).andExpect(status().isNoContent());
        Thread.sleep(5);
        postAs("/api/conversations/" + conversationId + "/messages", stayerToken,
                "{\"body\":\"Ya se ha ido; ahora hablamos tranquilos.\"}").andExpect(status().isOk());

        // The one who left reads the history as it was, and the count says so (S-93).
        var frozen = jsonOf(getAs("/api/conversations/" + conversationId, leaverToken));
        assertThat(frozen.path("messages")).hasSize(1);
        assertThat(frozen.path("messageCount").asLong()).isEqualTo(1);
        assertThat(frozen.toString()).doesNotContain("hablamos tranquilos");
        // The ones who stayed see everything.
        var live = jsonOf(getAs("/api/conversations/" + conversationId, stayerToken));
        assertThat(live.path("messages")).hasSize(2);
        assertThat(live.path("messageCount").asLong()).isEqualTo(2);
    }

    @Test
    void anIsolationReachesTheConversationsAlreadyOpen() throws Exception {
        String isolated = registerNamed("dmisolated");
        String isolatedToken = login(isolated, "Serenidad123");
        String target = registerNamed("dmtarget");
        String targetToken = login(target, "Serenidad123");
        String admin = demoToken("admin");

        long conversationId = jsonOf(postAs("/api/conversations", isolatedToken, """
                {"title":"Seguimos por aquí","recipients":["%s"],"message":"¿Te parece si hablamos en privado?"}"""
                .formatted(target))).path("id").asLong();
        postAs("/api/moderation/users/" + isolated + "/isolate", admin,
                "{\"target\":\"" + target + "\",\"reason\":\"Tensión recurrente entre ambos\"}")
                .andExpect(status().isOk());

        // Opening a new conversation was already refused; the existing one must be too (S-94).
        postAs("/api/conversations", isolatedToken, """
                {"title":"Otra vez","recipients":["%s"],"message":"hola"}""".formatted(target))
                .andExpect(status().isForbidden());
        postAs("/api/conversations/" + conversationId + "/messages", isolatedToken, "{\"body\":\"sigo aquí\"}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("No puedes escribir en esta conversación: alguna de las "
                        + "personas no acepta tus mensajes."));
        // The isolation is directional: the other side may still answer.
        postAs("/api/conversations/" + conversationId + "/messages", targetToken, "{\"body\":\"prefiero no\"}")
                .andExpect(status().isOk());
    }

    private String demoToken(String username) throws Exception {
        return login(username, DEMO_PASSWORD);
    }
}
