package com.serenity.forum.audit;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The revision history of a record (ADR 0006, phase 5): every version of a row with
 * whoever wrote it.
 *
 * <p>This is the piece that makes a read-only panel acceptable. The audit columns
 * remember the last hand only —who created, who last modified, who deleted—; the
 * revisions remember all of them, so a row that was edited five times and then
 * deleted can still be accounted for.</p>
 */
class RevisionHistoryTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final String ADMIN = "admin";
    private static final String STAFF = "EquipoSerenidad";

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void everyVersionOfAMessageKeepsItsAuthor() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("historial");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo con historial de revisiones",
                "Mensaje inicial con historial.");
        long postId = postIdOf(threadId, memberToken, "Mensaje inicial con historial");

        putAs("/api/posts/" + postId, memberToken, "{\"content\":\"Mensaje inicial corregido por su autor.\"}")
                .andExpect(status().isOk());

        JsonNode history = jsonOf(getAs("/api/admin/records/posts/" + postId + "/history", admin));
        assertThat(history.size()).isGreaterThanOrEqualTo(2);
        // Newest first: the correction, then the birth of the message.
        assertThat(history.get(0).path("type").asText()).isEqualTo("MODIFICADO");
        assertThat(history.get(0).path("username").asText()).isEqualTo(member);
        assertThat(history.get(history.size() - 1).path("type").asText()).isEqualTo("CREADO");
        assertThat(history.get(history.size() - 1).path("username").asText()).isEqualTo(member);
        assertThat(history.get(0).path("rev").asLong())
                .isGreaterThan(history.get(history.size() - 1).path("rev").asLong());
        assertThat(history.get(0).path("at").asText()).isNotEmpty();
    }

    @Test
    void theHistoryOfADeletedMessageSurvivesTheDeletion() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("historialborrado");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo cuyo mensaje se borra",
                "Mensaje inicial del hilo.");
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Respuesta que su autor borra después.\"}").andExpect(status().isCreated());
        long replyId = postIdOf(threadId, memberToken, "Respuesta que su autor borra después");
        int before = jsonOf(getAs("/api/admin/records/posts/" + replyId + "/history", admin)).size();

        deleteAs("/api/posts/" + replyId, memberToken).andExpect(status().is2xxSuccessful());

        // Nothing is loaded by the board any more, and the history is still there.
        assertThat(jsonOf(getAs("/api/threads/" + threadId, memberToken)).toString())
                .doesNotContain("Respuesta que su autor borra después");
        JsonNode history = jsonOf(getAs("/api/admin/records/posts/" + replyId + "/history", admin));
        assertThat(history.size()).isEqualTo(before + 1);
        // Deleting logically is a modification of the row: the revision carries the
        // moment and the author, and the audit columns of that version say it is gone.
        assertThat(history.get(0).path("type").asText()).isEqualTo("MODIFICADO");
        assertThat(history.get(0).path("username").asText()).isEqualTo(member);
        assertThat(jsonOf(getAs("/api/admin/records/posts/" + replyId, admin)).path("deleted").asBoolean()).isTrue();
    }

    @Test
    void writesWithNobodyBehindThemAreStampedAsTheSystem() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        // The demonstration seed writes without a security context: those revisions
        // belong to the system, and saying so is better than leaving them blank. The
        // oldest thread of the board is one of them, whichever tests ran before.
        Long seededThread = jdbc.queryForObject("select min(id) from forum_threads", Long.class);
        assertThat(seededThread).isNotNull();

        JsonNode history = jsonOf(getAs("/api/admin/records/forum_threads/" + seededThread + "/history", admin));
        assertThat(history.size()).isGreaterThan(0);
        assertThat(history.get(history.size() - 1).path("username").asText()).isEqualTo("sistema");
        assertThat(history.get(history.size() - 1).path("memberId").isNull()
                || history.get(history.size() - 1).path("memberId").isMissingNode()).isTrue();
    }

    @Test
    void presenceDoesNotWriteTheHistoryOfAnAccount() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("presencia");
        String token = login(member, "Serenidad123");
        Long memberId = jdbc.queryForObject("select id from users where username = ?", Long.class, member);
        String history = "/api/admin/records/users/" + memberId + "/history";
        int before = jsonOf(getAs(history, admin)).size();

        // A heartbeat per navigation and a stale presence stamp on the next
        // request: neither is an edit of the account. They used to open one
        // revision each, so the history of a member was mostly noise.
        for (String section : new String[] {"un hilo", "la portada del foro", "las novedades"}) {
            postAs("/api/presence/ping", token, "{\"section\":\"" + section + "\"}")
                    .andExpect(status().isNoContent());
        }
        jdbc.update("update users set last_seen_at = ? where id = ?",
                java.sql.Timestamp.from(java.time.Instant.now().minus(java.time.Duration.ofMinutes(10))),
                memberId);
        getAs("/api/members/me/settings", token).andExpect(status().isOk());

        JsonNode after = jsonOf(getAs(history, admin));
        assertThat(after.size()).as("revisions of the account after presence writes").isEqualTo(before);
        // The writes themselves landed: section and stamp are current.
        var profile = jsonOf(getAs("/api/members/" + member, token));
        assertThat(profile.path("lastSection").asText()).isEqualTo("las novedades");
        assertThat(profile.path("member").path("online").asBoolean()).isTrue();
        var card = jsonOf(getAs("/api/admin/records/users/" + memberId, admin));
        assertThat(card.path("updatedBy").isNull()).as("presence must not stamp the trail").isTrue();
    }

    @Test
    void theHistoryIsForAdministratorsOnly() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("historialmiembro");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo de permisos del historial",
                "Mensaje inicial de permisos.");
        long postId = postIdOf(threadId, memberToken, "Mensaje inicial de permisos");
        String history = "/api/admin/records/posts/" + postId + "/history";

        assertThat(jsonOf(getAs(history, admin)).size()).isGreaterThan(0);
        getAs(history, login(STAFF, DEMO_PASSWORD)).andExpect(status().isForbidden());
        getAs(history, memberToken).andExpect(status().isForbidden());
        getAs(history, null).andExpect(status().isUnauthorized());
        // A row that never existed answers 404 rather than an empty history.
        getAs("/api/admin/records/posts/99999999/history", admin).andExpect(status().isNotFound());
        getAs("/api/admin/records/no_existe/1/history", admin).andExpect(status().isNotFound());
    }

    // ---- helpers -------------------------------------------------------

    private long postIdOf(long threadId, String token, String content) throws Exception {
        for (JsonNode item : jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items")) {
            if (item.path("content").asText().contains(content)) {
                return item.path("id").asLong();
            }
        }
        throw new AssertionError("Ningún mensaje del hilo " + threadId + " contiene «" + content + "»");
    }
}
