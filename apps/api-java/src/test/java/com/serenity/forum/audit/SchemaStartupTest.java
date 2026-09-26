package com.serenity.forum.audit;

import java.sql.DriverManager;
import java.util.UUID;

import com.serenity.forum.support.BaseIntegrationTest;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/** The current entity model must start with Flyway's schema, not Hibernate-generated tables. */
class SchemaStartupTest extends BaseIntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private Flyway flyway;

    @Test
    void startsWithoutRetiredTelemetryTables() {
        assertThat(flyway.info().pending()).isEmpty();
        assertThat(jdbc.queryForList("""
                SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
                WHERE TABLE_SCHEMA = 'PUBLIC'
                """, String.class))
                .contains("AUDIT_LOG", "MODERATION_LOG", "REVINFO")
                .doesNotContain("EVENT_JOURNAL", "SYSTEM_LOGS");
    }

    @Test
    void upgradesExistingSchemaWithoutLosingCanonicalAudit() throws Exception {
        String url = "jdbc:h2:mem:upgrade-" + UUID.randomUUID();
        // Keep the in-memory database alive only for this test's connection lifetime.
        try (var connection = DriverManager.getConnection(url, "sa", "");
                var statement = connection.createStatement()) {
            Flyway.configure().dataSource(url, "sa", "").target("33").load().migrate();
            statement.executeUpdate("""
                    INSERT INTO audit_log (actor, action, detail, created_at)
                    VALUES ('sistema', 'REGRESSION_TEST', 'preserved', CURRENT_TIMESTAMP)
                    """);

            Flyway upgraded = Flyway.configure().dataSource(url, "sa", "").load();
            upgraded.migrate();
            upgraded.validate();
            assertThat(upgraded.migrate().migrationsExecuted).isZero();

            try (var rows = statement.executeQuery("""
                    SELECT detail FROM audit_log WHERE action = 'REGRESSION_TEST'
                    """)) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isEqualTo("preserved");
                assertThat(rows.next()).isFalse();
            }
            try (var rows = statement.executeQuery("""
                    SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
                    WHERE TABLE_SCHEMA = 'PUBLIC' AND TABLE_NAME IN ('EVENT_JOURNAL', 'SYSTEM_LOGS')
                    """)) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getInt(1)).isZero();
            }
        }
    }

}
