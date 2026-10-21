package com.serenity.forum.user;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.notification.NotificationStreamService;
import com.serenity.forum.support.BaseIntegrationTest;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A member asks to leave (ADR 0018): the password is required, the account
 * keeps working for the reflection period, the request can be cancelled, and
 * when the period is over the nightly task applies the tombstone and erases
 * the personal rows that are nobody else's conversation.
 */
class SelfServiceDeletionFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Autowired
    private AccountDeletionService deletions;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private NotificationStreamService streams;

    @Test
    void theRequestNeedsThePasswordAndCanBeCancelledWithoutTouchingAnything() throws Exception {
        String member = registerNamed("indecisa");
        String token = login(member, PASSWORD);

        postAs("/api/members/me/deletion", token, "{\"password\":\"otra_cosa_123\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/members/me/deletion", token, "{\"password\":\"\"}")
                .andExpect(status().isBadRequest());
        getAs("/api/auth/me", token).andExpect(jsonPath("$.deletionScheduledFor").doesNotExist());

        Instant before = Instant.now();
        JsonNode self = jsonOf(postAs("/api/members/me/deletion", token, "{\"password\":\"" + PASSWORD + "\"}")
                .andExpect(status().isOk()));
        Instant scheduled = Instant.parse(self.path("deletionScheduledFor").asText());
        assertThat(scheduled).isAfter(before.plus(Duration.ofDays(13))).isBefore(before.plus(Duration.ofDays(15)));

        // Still a working account meanwhile: the date travels with /me and posting works.
        getAs("/api/auth/me", token).andExpect(jsonPath("$.deletionScheduledFor").value(scheduled.toString()));
        createThread(token, "ansiedad", "Todavía estoy aquí", "Pedí la baja pero sigo pudiendo escribir.");

        // Not due yet: the nightly task leaves the account alone.
        assertThat(deletions.executeDueAt(Instant.now())).isZero();
        getAs("/api/members/" + member, null).andExpect(status().isOk());

        jsonOf(deleteAs("/api/members/me/deletion", token).andExpect(status().isOk()));
        getAs("/api/auth/me", token).andExpect(jsonPath("$.deletionScheduledFor").doesNotExist());
        deleteAs("/api/members/me/deletion", token).andExpect(status().isBadRequest());
        assertThat(auditTrail.findAll()).extracting("action")
                .contains("account_deletion_requested", "account_deletion_cancelled");
    }

    @Test
    void whenThePeriodIsOverTheAccountIsErasedWithItsPersonalRows() throws Exception {
        String member = registerNamed("sevadeveras");
        String token = login(member, PASSWORD);
        String friend = registerNamed("sequeda");
        String friendToken = login(friend, PASSWORD);
        long threadId = createThread(friendToken, "ansiedad", "Un hilo que seguir", "Para marcar y vigilar.");

        putAs("/api/mood/today", token, "{\"mood\":2,\"note\":\"una nota muy privada\"}").andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/bookmark", token, "{}").andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/watch", token, "{}").andExpect(status().isOk());
        postAs("/api/members/" + friend + "/follow", token, "{}").andExpect(status().is2xxSuccessful());
        postAs("/api/members/" + member + "/follow", friendToken, "{}").andExpect(status().is2xxSuccessful());
        postAs("/api/members/me/deletion", token, "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isOk());
        long id = jdbc.queryForObject("select id from users where username = ?", Long.class, member);
        assertThat(count("mood_entries", id)).isEqualTo(1);
        assertThat(count("mood_entries_aud", id)).isGreaterThanOrEqualTo(1);

        int erased = deletions.executeDueAt(Instant.now().plus(AccountDeletionService.REFLECTION).plusSeconds(1));

        assertThat(erased).isEqualTo(1);
        getAs("/api/auth/me", token).andExpect(status().isUnauthorized());
        getAs("/api/members/" + member, null).andExpect(status().isNotFound());
        assertThat(count("mood_entries", id)).isZero();
        assertThat(count("mood_entries_aud", id)).isZero();
        assertThat(count("bookmarks", id)).isZero();
        assertThat(count("thread_watches", id)).isZero();
        Integer follows = jdbc.queryForObject(
                "select count(*) from user_follows where follower_id = ? or followed_id = ?", Integer.class, id, id);
        assertThat(follows).isZero();
        // The friend keeps their thread and no longer counts a follower.
        getAs("/api/members/" + friend, null).andExpect(jsonPath("$.followersCount").value(0));
        Map<String, Object> row = jdbc.queryForMap(
                "select deleted, deletion_requested_at, bio, totp_enabled from users where id = ?", id);
        assertThat(row.get("DELETED")).isEqualTo(Boolean.TRUE);
        assertThat(row.get("DELETION_REQUESTED_AT")).isNull();
        assertThat(auditTrail.findAll()).extracting("action").contains("personal_data_erased");
        // Running again finds nothing to do.
        assertThat(deletions.executeDueAt(Instant.now().plus(Duration.ofDays(30)))).isZero();
    }

    @Test
    void theErasureAlsoClearsInboxIgnoresTrophiesVisitsAndSignInAddresses() throws Exception {
        String member = registerNamed("sinrastro");
        String token = login(member, PASSWORD);
        String other = registerNamed("otraparte");
        String otherToken = login(other, PASSWORD);
        long threadId = createThread(token, "ansiedad", "Hilo para recibir una respuesta", "Contenido suficiente.");
        postAs("/api/threads/" + threadId + "/posts", otherToken, "{\"content\":\"Respuesta que notifica.\"}")
                .andExpect(status().isCreated());
        putAs("/api/members/" + other + "/ignore", token, "{}").andExpect(status().is2xxSuccessful());
        getAs("/api/categories/ansiedad/threads", token).andExpect(status().isOk());
        long id = jdbc.queryForObject("select id from users where username = ?", Long.class, member);
        assertThat(rows("user_login_ips", "username = ?", member)).isGreaterThanOrEqualTo(1);
        assertThat(rows("notifications", "recipient_id = ?", id)).isGreaterThanOrEqualTo(1);
        assertThat(rows("user_ignores", "ignorer_id = ?", id)).isEqualTo(1);

        postAs("/api/members/me/deletion", token, "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isOk());
        deletions.executeDueAt(Instant.now().plus(AccountDeletionService.REFLECTION).plusSeconds(1));

        assertThat(rows("user_login_ips", "username = ?", member)).isZero();
        assertThat(rows("notifications", "recipient_id = ?", id)).isZero();
        assertThat(rows("notifications_aud", "recipient_id = ?", id)).isZero();
        assertThat(rows("user_ignores", "ignorer_id = ? or ignored_id = ?", id, id)).isZero();
        assertThat(rows("user_trophies", "user_id = ?", id)).isZero();
        assertThat(rows("forum_visits", "user_id = ?", id)).isZero();
        // The reply of the other member and the thread itself survive under the reserved name.
        getAs("/api/threads/" + threadId, otherToken).andExpect(status().isOk());
    }

    @Test
    void nothingRingsForTheTombstoneAndItsPreferencesAndPermissionsGoWithIt() throws Exception {
        String member = registerNamed("silencioso");
        String token = login(member, PASSWORD);
        String other = registerNamed("insistente");
        String otherToken = login(other, PASSWORD);
        String adminToken = login("admin", "Serenidad2026");
        putAs("/api/members/me/settings", token, "{\"showOnline\":false}").andExpect(status().isOk());
        putAs("/api/admin/users/" + member + "/permissions", adminToken,
                "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":true}]}")
                .andExpect(status().isOk());
        long conversationId = jsonOf(postAs("/api/conversations", otherToken, """
                {"title":"Antes de irte","recipients":["%s"],"message":"Un mensaje que aún suena."}"""
                .formatted(member))).path("id").asLong();
        long id = jdbc.queryForObject("select id from users where username = ?", Long.class, member);
        assertThat(rows("notifications", "recipient_id = ?", id)).isEqualTo(1);
        assertThat(rows("user_settings", "user_id = ?", id)).isEqualTo(1);
        assertThat(rows("user_permissions", "user_id = ?", id)).isEqualTo(1);
        streams.subscribe(member);

        postAs("/api/members/me/deletion", token, "{\"password\":\"" + PASSWORD + "\"}").andExpect(status().isOk());
        deletions.executeDueAt(Instant.now().plus(AccountDeletionService.REFLECTION).plusSeconds(1));

        // The live channel went with the account, and so did preferences and grants.
        assertThat(streams.openStreams(member)).isZero();
        assertThat(rows("user_settings", "user_id = ?", id)).isZero();
        assertThat(rows("user_permissions", "user_id = ?", id)).isZero();
        assertThat(rows("notifications", "recipient_id = ?", id)).isZero();

        // The other party may still write into the old conversation: nothing rings for the tombstone.
        postAs("/api/conversations/" + conversationId + "/messages", otherToken,
                "{\"body\":\"¿Sigues ahí?\"}").andExpect(status().is2xxSuccessful());
        assertThat(rows("notifications", "recipient_id = ?", id)).isZero();
    }

    @Test
    void teamAccountsCannotLeaveByThemselves() throws Exception {
        String staff = login("EquipoSerenidad", "Serenidad2026");
        postAs("/api/members/me/deletion", staff, "{\"password\":\"Serenidad2026\"}")
                .andExpect(status().isForbidden());
    }

    private int rows(String table, String where, Object... args) {
        Integer n = jdbc.queryForObject("select count(*) from " + table + " where " + where, Integer.class, args);
        return n == null ? 0 : n;
    }

    private int count(String table, long userId) {
        Integer n = jdbc.queryForObject("select count(*) from " + table + " where user_id = ?", Integer.class, userId);
        return n == null ? 0 : n;
    }
}
