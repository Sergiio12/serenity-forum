package com.serenity.forum.config;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import com.serenity.forum.support.BaseIntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Starts the complete application against PostgreSQL when explicitly enabled
 * ({@code SERENITY_RUN_POSTGRES_TESTS=true}; {@code scripts-agent-ai/postgres-smoke.sh}
 * does it against an embedded server). The context itself is half the test:
 * Flyway applies the PostgreSQL dialect of every migration and Hibernate
 * validates the entities against the resulting schema. The other half walks
 * the paths that behaved differently on the production engine: PostgreSQL
 * refuses a write inside a read-only transaction and does not cast booleans to
 * integers, two things H2 lets through, so the rest of the suite cannot see them.
 *
 * <p>The expected migration count is read from the classpath, not written here:
 * a number typed by hand went stale (it said 45 with 49 migrations on disk) and
 * nobody noticed, because this class only runs when asked.
 */
@ActiveProfiles("postgres")
@EnabledIfEnvironmentVariable(named = "SERENITY_RUN_POSTGRES_TESTS", matches = "true")
class PostgresSmokeTest extends BaseIntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void appliesEveryMigrationAndValidatesTheCurrentSchema() throws IOException {
        assertThat(jdbc.queryForObject("SELECT version()", String.class)).startsWith("PostgreSQL");

        int onDisk = migrationsOnDisk();
        assertThat(onDisk).as("migraciones en db/migration-postgres").isGreaterThanOrEqualTo(49);
        List<Map<String, Object>> history = jdbc.queryForList(
                "SELECT version, success FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank");
        assertThat(history).as("una fila de flyway_schema_history por migración").hasSize(onDisk);
        assertThat(history).allSatisfy(row -> assertThat(row.get("success")).isEqualTo(Boolean.TRUE));
        assertThat(history.get(history.size() - 1).get("version")).isEqualTo(String.valueOf(onDisk));
    }

    @Test
    void theNewestMigrationsLeftTheirMarkOnTheSchema() {
        // V27 renamed invite_codes.created_by (the H2 spelling of that rename was
        // what broke PostgreSQL deployments); V45 added the resources wiki; V49 the
        // self-service deletion column (ADR 0018).
        assertThat(columnExists("invite_codes", "created_by_name")).isTrue();
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM information_schema.tables
                WHERE table_schema = current_schema() AND table_name = 'forum_resources'
                """, Integer.class)).isEqualTo(1);
        assertThat(columnExists("users", "deletion_requested_at")).isTrue();
    }

    @Test
    void aMemberCanWriteSearchAndExportOnTheProductionEngine() throws Exception {
        String username = registerNamed("pg_humo");
        String token = login(username, "Password123");
        long threadId = createThread(token, "ansiedad", "Humo sobre PostgreSQL",
                "Primer mensaje escrito contra el motor de producción.");
        postAs("/api/threads/" + threadId + "/posts", token, """
                {"content":"Y una respuesta, para que haya dos mensajes y una última palabra."}
                """).andExpect(status().isCreated());
        putAs("/api/mood/today", token, """
                {"mood":3,"note":"Probando el motor."}
                """).andExpect(status().isOk());

        getAs("/api/threads/" + threadId, token).andExpect(status().isOk());
        getAs("/api/categories", token).andExpect(status().isOk());
        getAs("/api/search?q=PostgreSQL", token).andExpect(status().isOk());
        getAs("/api/members/" + username, token).andExpect(status().isOk());
        getAs("/api/notifications", token).andExpect(status().isOk());

        // A member who never opened the settings page has no settings row: the
        // export must answer with the defaults, not try to insert one inside its
        // read-only transaction (a 500 on PostgreSQL until 2.104.3).
        JsonNode export = jsonOf(getAs("/api/members/me/export", token).andExpect(status().isOk()));
        assertThat(export.path("settings").has("dmPolicy")).isTrue();
        assertThat(export.path("threads").path("count").asInt()).isEqualTo(1);
        assertThat(export.path("posts").path("count").asInt()).isEqualTo(2);
        assertThat(export.path("moodEntries").path("count").asInt()).isEqualTo(1);
    }

    @Test
    void theStaffConsoleReadsItsQueuesOnTheProductionEngine() throws Exception {
        String admin = login("admin", "Serenidad2026");
        getAs("/api/moderation/overview", admin).andExpect(status().isOk());
        getAs("/api/reports?status=OPEN", admin).andExpect(status().isOk());
        getAs("/api/moderation/log", admin).andExpect(status().isOk());
        getAs("/api/moderation/log?action=WARN", admin).andExpect(status().isOk());
        getAs("/api/moderation/log?moderator=admin", admin).andExpect(status().isOk());
        getAs("/api/moderation/log?action=WARN&moderator=admin", admin).andExpect(status().isOk());
        getAs("/api/admin/audit?actor=admin&action=invite_created", admin).andExpect(status().isOk());
        getAs("/api/moderation/safety", admin).andExpect(status().isOk());
        getAs("/api/admin/audit", admin).andExpect(status().isOk());
        getAs("/api/stats", admin).andExpect(status().isOk());
    }

    private boolean columnExists(String table, String column) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?
                """, Integer.class, table, column);
        return count != null && count == 1;
    }

    private static int migrationsOnDisk() throws IOException {
        Resource[] files = new PathMatchingResourcePatternResolver()
                .getResources("classpath*:db/migration-postgres/V*__*.sql");
        return files.length;
    }
}
