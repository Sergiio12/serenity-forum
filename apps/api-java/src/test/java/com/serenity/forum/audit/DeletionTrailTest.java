package com.serenity.forum.audit;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Deletions leave an event in the security trail (ADR 0006, phase 4): the console
 * that already reads {@code audit_log} —{@code tools/audit-viewer} and the NDJSON
 * export— sees what left the board without knowing a thing about the audit columns.
 *
 * <p>The rows are read through the export endpoint on purpose, filtering by action:
 * that is exactly how the existing tooling consumes the trail, so the test checks
 * the contract that matters rather than the table.</p>
 */
class DeletionTrailTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final String ADMIN = "admin";
    private static final String STAFF = "EquipoSerenidad";

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void deletingAndRestoringContentLeavesEventsInTheSecurityTrail() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String staff = login(STAFF, DEMO_PASSWORD);
        String member = registerNamed("pistaborrados");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo de la pista de borrados",
                "Mensaje inicial de la pista.");
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Respuesta que su autor retira.\"}").andExpect(status().isCreated());
        long replyId = postIdOf(threadId, memberToken, "Respuesta que su autor retira");

        deleteAs("/api/posts/" + replyId, memberToken).andExpect(status().is2xxSuccessful());
        deleteAs("/api/threads/" + threadId, staff).andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/restore", staff, null).andExpect(status().isOk());

        String deletions = trail(admin, "record_deleted", null);
        assertThat(deletions).contains("Mensaje " + replyId + " borrado").contains(member);
        assertThat(deletions).contains("Hilo " + threadId + " borrado por la moderación").contains(STAFF);
        assertThat(trail(admin, "record_restored", null)).contains("Hilo " + threadId + " restaurado");
    }

    @Test
    void deletingAnAccountRecordsWhoDidIt() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("cuentapista");
        Long memberId = jdbc.queryForObject("select id from users where username = ?", Long.class, member);
        Long adminId = jdbc.queryForObject("select id from users where username = ?", Long.class, ADMIN);

        deleteAs("/api/admin/users/" + member, admin).andExpect(status().is2xxSuccessful());

        // The account kept the instant it left; until now it did not keep who sent it away.
        assertThat(jdbc.queryForObject("select deleted from users where id = ?", Boolean.class, memberId)).isTrue();
        assertThat(jdbc.queryForObject("select deleted_by from users where id = ?", Long.class, memberId))
                .isEqualTo(adminId);
        assertThat(trail(admin, "record_deleted", ADMIN)).contains("Cuenta " + memberId + " eliminada");
        // And the audit sections see the account as deleted content.
        JsonNode card = jsonOf(getAs("/api/admin/records/users/" + memberId, admin));
        assertThat(card.path("deleted").asBoolean()).isTrue();
        assertThat(card.path("deletedBy").asText()).isEqualTo(ADMIN);
    }

    @Test
    void removingGovernanceRecordsLeavesEventsToo() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("gobiernopista");
        String memberToken = login(member, "Serenidad123");

        long filterId = jsonOf(postAs("/api/admin/word-filters", admin,
                "{\"pattern\":\"zarandajapista\",\"action\":\"BLOCK\"}").andExpect(status().isCreated()))
                .path("id").asLong();
        deleteAs("/api/admin/word-filters/" + filterId, admin).andExpect(status().isNoContent());

        long noteId = jsonOf(postAs("/api/moderation/users/" + member + "/notes", admin,
                "{\"note\":\"Nota de la pista de borrados.\"}").andExpect(status().isOk())).path("id").asLong();
        deleteAs("/api/moderation/notes/" + noteId, admin).andExpect(status().isOk());

        long wallId = jsonOf(postAs("/api/members/" + member + "/wall", memberToken,
                "{\"body\":\"Mensaje de muro de la pista.\"}").andExpect(status().isCreated())).path("id").asLong();
        deleteAs("/api/profile-posts/" + wallId, memberToken).andExpect(status().isNoContent());

        String byAdmin = trail(admin, "record_deleted", ADMIN);
        assertThat(byAdmin).contains("Filtro de palabras " + filterId + " retirado");
        assertThat(byAdmin).contains("Nota del equipo " + noteId + " retirada");
        assertThat(trail(admin, "record_deleted", member)).contains("Publicación de muro " + wallId + " borrada");
    }

    // ---- helpers -------------------------------------------------------

    /** The security trail as the existing tooling reads it: NDJSON filtered by action. */
    private String trail(String admin, String action, String actor) throws Exception {
        String query = "/api/admin/audit/export?action=" + action + (actor == null ? "" : "&actor=" + actor);
        return getAs(query, admin).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private long postIdOf(long threadId, String token, String content) throws Exception {
        for (JsonNode item : jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items")) {
            if (item.path("content").asText().contains(content)) {
                return item.path("id").asLong();
            }
        }
        throw new AssertionError("Ningún mensaje del hilo " + threadId + " contiene «" + content + "»");
    }
}
