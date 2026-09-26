package com.serenity.forum.audit;

import java.nio.file.Path;
import java.sql.DriverManager;

import com.serenity.forum.ForumApplication;
import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;

/** Exercises the reported file-backed V35 upgrade and a second start on the same database. */
class PersistentSchemaStartupTest {

    @TempDir
    private Path directory;

    @Test
    void upgradesAndRestartsWithValidatedEntitiesAndExistingData() throws Exception {
        String url = "jdbc:h2:file:" + directory.resolve("serenity").toAbsolutePath().toString().replace('\\', '/')
                + ";MODE=LEGACY;AUTO_SERVER=FALSE";
        Flyway.configure().dataSource(url, "sa", "").target("35").load().migrate();
        try (var connection = DriverManager.getConnection(url, "sa", "");
                var statement = connection.createStatement()) {
            statement.executeUpdate("""
                    INSERT INTO audit_log (actor, action, detail, created_at)
                    VALUES ('sistema', 'STARTUP_TEST', 'existing data', CURRENT_TIMESTAMP)
                    """);
        }

        // First boot upgrades V35; the next boot must validate the already migrated file.
        for (int boot = 0; boot < 2; boot++) {
            try (var context = new SpringApplicationBuilder(ForumApplication.class).run(
                    "--spring.datasource.url=" + url,
                    "--spring.datasource.username=sa",
                    "--spring.datasource.password=",
                    "--spring.jpa.hibernate.ddl-auto=validate",
                    "--server.port=0",
                    "--serenity.seed-demo-data=false",
                    "--serenity.audit.endpoint=",
                    "--serenity.audit.token=")) {
                Flyway flyway = context.getBean(Flyway.class);
                assertThat(flyway.info().pending()).isEmpty();
                assertThat(context.getBean(EntityManagerFactory.class).isOpen()).isTrue();
                JdbcTemplate jdbc = context.getBean(JdbcTemplate.class);
                assertThat(jdbc.queryForObject(
                        "SELECT detail FROM audit_log WHERE action = 'STARTUP_TEST'", String.class))
                        .isEqualTo("existing data");
                assertThat(jdbc.queryForList("""
                        SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'PUBLIC'
                        """, String.class))
                        .contains("TAG_WATCHES", "NOTIFICATIONS_AUD", "FORUM_THREADS_AUD")
                        .doesNotContain("EVENT_JOURNAL", "SYSTEM_LOGS");
            }
        }
    }
}
