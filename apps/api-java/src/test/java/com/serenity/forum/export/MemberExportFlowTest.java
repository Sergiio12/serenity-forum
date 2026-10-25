package com.serenity.forum.export;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.auth.JwtService;
import com.serenity.forum.auth.StaleTokens;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A member downloads everything they gave the board, and only that: their
 * own words, settings and diary; never the other side of a conversation.
 * The download is rate limited per account and leaves a trail.
 */
class MemberExportFlowTest extends BaseIntegrationTest {

    @Autowired
    private UserRepository users;
    @Autowired
    private JwtService jwt;
    @Autowired
    private MailRecorder outbox;

    @Test
    void theExportHoldsTheMembersOwnWordsAndNothingFromAnybodyElse() throws Exception {
        String username = registerNamed("quien_exporta");
        String token = login(username, "Serenidad123");
        String otherName = registerNamed("quien_responde");
        String otherToken = login(otherName, "Serenidad123");

        long threadId = createThread(token, "ansiedad", "Mi hilo exportable", "Primer mensaje propio.");
        postAs("/api/threads/" + threadId + "/posts", otherToken, """
                {"content":"Respuesta ajena que no debe salir en la exportación."}
                """).andExpect(status().isCreated());
        postAs("/api/members/" + otherName + "/wall", token, """
                {"body":"Un saludo en tu muro."}
                """).andExpect(status().isCreated());
        putAs("/api/mood/today", token, """
                {"mood":4,"note":"Día tranquilo."}
                """).andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/bookmark", token, "").andExpect(status().isOk());
        postAs("/api/conversations", token, """
                {"title":"Hola","recipients":["%s"],"message":"Mensaje privado mío."}
                """.formatted(otherName)).andExpect(status().isCreated());

        MvcResult result = getAs("/api/members/me/export", token)
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andReturn();
        assertThat(result.getResponse().getHeader("Content-Disposition"))
                .startsWith("attachment").contains("serenity-" + username + "-");
        JsonNode export = objectMapper.readTree(result.getResponse().getContentAsString());

        assertThat(export.path("format").asText()).isEqualTo("serenity-member-export/2");
        assertThat(export.path("profile").path("username").asText()).isEqualTo(username);
        assertThat(export.path("profile").path("email").asText()).isEqualTo(username + "@test.local");
        assertThat(export.path("settings").has("dmPolicy")).isTrue();
        assertThat(texts(export, "threads", "title")).containsExactly("Mi hilo exportable");
        assertThat(texts(export, "posts", "content")).containsExactly("Primer mensaje propio.");
        assertThat(texts(export, "wallPosts", "body")).containsExactly("Un saludo en tu muro.");
        assertThat(texts(export, "wallPosts", "wallOf")).containsExactly(otherName);
        assertThat(texts(export, "privateMessages", "body")).containsExactly("Mensaje privado mío.");
        assertThat(texts(export, "moodEntries", "note")).containsExactly("Día tranquilo.");
        assertThat(texts(export, "bookmarks", "threadTitle")).containsExactly("Mi hilo exportable");
        assertThat(export.path("posts").path("count").asInt()).isEqualTo(1);
        assertThat(export.path("posts").path("truncated").asBoolean()).isFalse();
        assertThat(result.getResponse().getContentAsString()).doesNotContain("Respuesta ajena");

        // The other member's export only carries their own reply.
        JsonNode other = jsonOf(getAs("/api/members/me/export", otherToken).andExpect(status().isOk()));
        assertThat(texts(other, "posts", "content"))
                .containsExactly("Respuesta ajena que no debe salir en la exportación.");
        assertThat(other.path("privateMessages").path("count").asInt()).isZero();
        assertThat(other.path("threads").path("count").asInt()).isZero();
    }

    @Test
    void theSecondEditionAddsWhatTheMemberDidAndWhatTheServerKeepsAboutThem() throws Exception {
        String username = registerNamed("quien_actua");
        String token = login(username, "Serenidad123");
        String otherName = registerNamed("quien_recibe");
        String otherToken = login(otherName, "Serenidad123");
        String pollBody = "{\"title\":\"Hilo con encuesta propia\",\"content\":\"Contenido suficiente del hilo.\","
                + "\"tags\":[\"respiracion\"],"
                + "\"poll\":{\"question\":\"¿Qué te calma?\",\"options\":[\"Pasear\",\"Leer\"]}}";
        JsonNode thread = jsonOf(postAs("/api/categories/off-topic/threads", otherToken, pollBody)
                .andExpect(status().isCreated()));
        long threadId = thread.path("id").asLong();
        long optionId = thread.path("poll").path("options").get(0).path("id").asLong();
        long postId = jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items").get(0)
                .path("id").asLong();

        postAs("/api/threads/" + threadId + "/watch", token, "{}").andExpect(status().isOk());
        postAs("/api/tags/respiracion/watch", token, "{}").andExpect(status().is2xxSuccessful());
        putAs("/api/members/" + otherName + "/ignore", token, "{}").andExpect(status().is2xxSuccessful());
        postAs("/api/threads/" + threadId + "/poll/vote", token, "{\"optionId\":" + optionId + "}")
                .andExpect(status().isOk());
        postAs("/api/posts/" + postId + "/react", token, "{\"type\":\"LOVE\"}").andExpect(status().isOk());
        postAs("/api/posts/" + postId + "/thank", token, "{}").andExpect(status().isOk());
        postAs("/api/reports", token, "{\"postId\":" + postId + ",\"reason\":\"Motivo de prueba suficiente\"}")
                .andExpect(status().is2xxSuccessful());

        JsonNode activity = jsonOf(getAs("/api/members/me/export", token).andExpect(status().isOk()))
                .path("activity");
        assertThat(texts(activity, "watchedThreads", "threadTitle")).containsExactly("Hilo con encuesta propia");
        assertThat(texts(activity, "watchedTags", null)).containsExactly("respiracion");
        assertThat(texts(activity, "ignoredMembers", null)).containsExactly(otherName);
        assertThat(texts(activity, "pollVotes", "option")).containsExactly("Pasear");
        assertThat(texts(activity, "reactions", "type")).containsExactly("LOVE");
        assertThat(activity.path("thanks").path("count").asInt()).isEqualTo(1);
        assertThat(texts(activity, "reportsFiled", "reason")).containsExactly("Motivo de prueba suficiente");
        assertThat(activity.path("appeals").path("count").asInt()).isZero();
        // Security rows stay out, as the first edition decided.
        assertThat(activity.has("loginAddresses")).isFalse();
        assertThat(activity.has("pushSubscriptions")).isFalse();
        // The other member's export does not learn who ignored or reported them.
        JsonNode other = jsonOf(getAs("/api/members/me/export", otherToken).andExpect(status().isOk()));
        assertThat(other.path("activity").path("ignoredMembers").path("count").asInt()).isZero();
        assertThat(other.path("activity").path("reportsFiled").path("count").asInt()).isZero();
    }

    @Test
    void theDownloadIsRateLimitedPerAccountAndLeavesATrail() throws Exception {
        String username = registerNamed("quien_insiste");
        String token = login(username, "Serenidad123");

        for (int attempt = 0; attempt < MemberExportService.EXPORTS_PER_DAY; attempt++) {
            getAs("/api/members/me/export", token).andExpect(status().isOk());
        }
        // The refusal says when to come back: a day-long window, in seconds,
        // never zero (RFC 6585 Retry-After).
        String retryAfter = getAs("/api/members/me/export", token).andExpect(status().isTooManyRequests())
                .andReturn().getResponse().getHeader("Retry-After");
        assertThat(Long.parseLong(retryAfter)).isBetween(1L, 24L * 3600);

        List<String> actions = new ArrayList<>();
        auditTrail.findAll().stream()
                .filter(entry -> username.equals(entry.getActor()))
                .forEach(entry -> actions.add(entry.getAction()));
        assertThat(actions).filteredOn("data_exported"::equals).hasSize(MemberExportService.EXPORTS_PER_DAY);
    }

    @Test
    void theExportNeedsASession() throws Exception {
        getAs("/api/members/me/export", null).andExpect(status().isUnauthorized());
    }

    /**
     * The archive is what a stolen session would want most: it needs a
     * recent proof of credentials, and when it leaves, the owner hears about
     * it in the bell and in the mailbox (S-57). The audit download of the
     * administration, with everybody's addresses, is guarded the same way.
     */
    @Test
    void anOldSessionCannotDownloadTheArchiveAndTheOwnerHearsAboutEveryDownload() throws Exception {
        String username = registerNamed("quien_vigila");
        String token = login(username, "Serenidad123");
        ForumUser member = users.findByUsername(username).orElseThrow();
        String stale = StaleTokens.of(jwt, member);
        outbox.clear();

        getAs("/api/auth/me", stale).andExpect(status().isOk());
        JsonNode refusal = jsonOf(getAs("/api/members/me/export", stale).andExpect(status().isForbidden()));
        assertThat(refusal.path("type").asText()).isEqualTo("urn:serenity:problem:step-up-required");
        assertThat(outbox.sent()).isEmpty();

        getAs("/api/members/me/export", token).andExpect(status().isOk());
        JsonNode notice = jsonOf(getAs("/api/notifications", token)).path("items").get(0);
        assertThat(notice.path("type").asText()).isEqualTo("SECURITY");
        assertThat(notice.path("message").asText()).contains("copia de todos tus datos")
                .contains("cierra las demás sesiones");
        assertThat(notice.path("actorUsername").isNull()).isTrue();
        String address = username + "@test.local";
        assertThat(outbox.sentTo(address)).hasSize(1);
        assertThat(outbox.sentTo(address).get(0).subject()).contains("Copia de tus datos descargada");
        assertThat(outbox.sentTo(address).get(0).text()).contains("UTC").contains("cierra las demás sesiones");

        ForumUser admin = users.findByUsername("admin").orElseThrow();
        String staleAdmin = StaleTokens.of(jwt, admin);
        getAs("/api/admin/audit?limit=5", staleAdmin).andExpect(status().isOk());
        getAs("/api/admin/audit/export?limit=5", staleAdmin).andExpect(status().isForbidden());
        getAs("/api/admin/audit/export?limit=5", login("admin", "Serenidad2026")).andExpect(status().isOk());
    }

    private static List<String> texts(JsonNode export, String section, String field) {
        List<String> values = new ArrayList<>();
        export.path(section).path("items").forEach(item -> values.add(field == null ? item.asText()
                : item.path(field).asText()));
        return values;
    }
}
