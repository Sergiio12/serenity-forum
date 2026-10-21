package com.serenity.forum.audit;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Logical deletion of the records the team governs (ADR 0006, phase 3): a rule or a
 * note the staff takes out stops taking part, keeps its row and its actor, and a
 * rule created again over the same pattern comes back instead of duplicating it.
 *
 * <p>The rows are read with {@link JdbcTemplate} because the application cannot see
 * a deleted record any more —that is the whole point of the visibility filter—.</p>
 */
class GovernmentDeletionFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void removingAWordFilterStopsScreeningAndKeepsTheRow() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String memberToken = login(registerNamed("filtradogobierno"), "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo del filtro retirado",
                "Mensaje inicial sin la palabra filtrada.");

        long filterId = createFilter(admin, "zarandajagobierno", "BLOCK");
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Llevo una zarandajagobierno dentro del texto.\"}")
                .andExpect(status().isBadRequest());

        deleteAs("/api/admin/word-filters/" + filterId, admin).andExpect(status().isNoContent());

        // The rule stops screening right away: it is no longer loaded.
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Llevo una zarandajagobierno dentro del texto.\"}")
                .andExpect(status().isCreated());

        // And it disappears from the panel without leaving the database.
        JsonNode filters = jsonOf(getAs("/api/admin/word-filters", admin));
        assertThat(idsOf(filters)).doesNotContain(filterId);
        assertThat(deletedOf("word_filters", filterId)).isTrue();
        assertThat(jdbc.queryForObject("select deleted_by from word_filters where id = ?", Long.class, filterId))
                .isEqualTo(memberId("admin"));
        assertThat(jdbc.queryForObject("select deleted_at is not null from word_filters where id = ?",
                Boolean.class, filterId)).isTrue();
        // The moderation trail keeps the removal, as it always did.
        assertThat(jdbc.queryForObject("select count(*) from moderation_log where action = ? and target_label = ?",
                Integer.class, "WORD_FILTER_REMOVED", "zarandajagobierno")).isEqualTo(1);
    }

    @Test
    void creatingARemovedPatternAgainBringsTheSameRuleBack() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String memberToken = login(registerNamed("resucitado"), "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo del filtro recuperado",
                "Mensaje inicial sin la palabra filtrada.");

        long filterId = createFilter(admin, "zarandajarecuperada", "BLOCK");
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Aquí hay una zarandajarecuperada.\"}")
                .andExpect(status().isBadRequest());
        deleteAs("/api/admin/word-filters/" + filterId, admin).andExpect(status().isNoContent());

        // The unique index on the pattern is still held by the hidden row, so
        // creating it again restores that row instead of failing or duplicating it.
        JsonNode revived = jsonOf(postAs("/api/admin/word-filters", admin,
                "{\"pattern\":\"zarandajarecuperada\",\"action\":\"QUARANTINE\"}")
                .andExpect(status().isCreated()));
        assertThat(revived.path("id").asLong()).isEqualTo(filterId);
        assertThat(jdbc.queryForObject("select count(*) from word_filters where pattern = ?",
                Integer.class, "zarandajarecuperada")).isEqualTo(1);
        assertThat(deletedOf("word_filters", filterId)).isFalse();
        assertThat(jdbc.queryForObject("select deleted_at is null and deleted_by is null from word_filters "
                + "where id = ?", Boolean.class, filterId)).isTrue();
        assertThat(jdbc.queryForObject("select action from word_filters where id = ?", String.class, filterId))
                .isEqualTo("QUARANTINE");
        // The rule keeps how many times it has ever matched: the trail is one row.
        assertThat(jdbc.queryForObject("select hits from word_filters where id = ?", Integer.class, filterId))
                .isEqualTo(1);

        // It screens again with its new action, and the thread stays clean.
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Aquí hay otra zarandajarecuperada.\"}")
                .andExpect(status().isCreated());
        // Counted, not read as a number: H2 casts the boolean to an int, PostgreSQL refuses to.
        assertThat(jdbc.queryForObject("select count(*) from posts where thread_id = ? and quarantined = true",
                Integer.class, threadId)).isEqualTo(1);
    }

    @Test
    void removingAMemberNoteHidesItAndRecordsWhoDidIt() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String target = registerNamed("notagobierno");

        JsonNode created = jsonOf(postAs("/api/moderation/users/" + target + "/notes", admin,
                "{\"note\":\"Patrón de tono agresivo en desahogo.\"}").andExpect(status().isOk()));
        long noteId = created.path("id").asLong();
        assertThat(jsonOf(getAs("/api/moderation/users/" + target + "/notes", admin)).size()).isEqualTo(1);

        deleteAs("/api/moderation/notes/" + noteId, admin).andExpect(status().isOk());

        assertThat(jsonOf(getAs("/api/moderation/users/" + target + "/notes", admin)).size()).isZero();
        assertThat(deletedOf("member_notes", noteId)).isTrue();
        assertThat(jdbc.queryForObject("select deleted_by from member_notes where id = ?", Long.class, noteId))
                .isEqualTo(memberId("admin"));
        // The note itself is still there for whoever has to answer for it later.
        assertThat(jdbc.queryForObject("select note from member_notes where id = ?", String.class, noteId))
                .isEqualTo("Patrón de tono agresivo en desahogo.");
    }

    // ---- helpers -------------------------------------------------------

    private long createFilter(String admin, String pattern, String action) throws Exception {
        MvcResult result = postAs("/api/admin/word-filters", admin,
                "{\"pattern\":\"" + pattern + "\",\"action\":\"" + action + "\"}")
                .andExpect(status().isCreated()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("id").asLong();
    }

    private List<Long> idsOf(JsonNode filters) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode filter : filters) {
            ids.add(filter.path("id").asLong());
        }
        return ids;
    }

    private Boolean deletedOf(String table, long id) {
        return jdbc.queryForObject("select deleted from " + table + " where id = ?", Boolean.class, id);
    }

    private Long memberId(String username) {
        return jdbc.queryForObject("select id from users where username = ?", Long.class, username);
    }
}
