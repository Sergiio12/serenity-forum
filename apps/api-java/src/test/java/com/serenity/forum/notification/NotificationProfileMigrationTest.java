package com.serenity.forum.notification;

import java.sql.DriverManager;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** Existing inbox and audit rows survive the addition of a wall destination. */
class NotificationProfileMigrationTest {

    @Test
    void upgradesV57WithoutGuessingOldWallTargets() throws Exception {
        String url = "jdbc:h2:mem:notification-upgrade-" + UUID.randomUUID() + ";MODE=LEGACY";
        try (var connection = DriverManager.getConnection(url, "sa", "");
                var statement = connection.createStatement()) {
            Flyway.configure().dataSource(url, "sa", "").target("57").load().migrate();
            statement.executeUpdate("""
                    INSERT INTO users (id, username, email, password_hash, role, created_at, last_seen_at)
                    VALUES (100, 'historia', 'old@example.invalid', 'hash', 'MEMBER', CURRENT_TIMESTAMP,
                            CURRENT_TIMESTAMP)
                    """);
            statement.executeUpdate("""
                    INSERT INTO notifications (id, recipient_id, type, message, created_at)
                    VALUES (100, 100, 'PROFILE_REPLY', 'Mensaje anterior', CURRENT_TIMESTAMP)
                    """);
            statement.executeUpdate("""
                    INSERT INTO revinfo (rev, revtimestamp, username) VALUES (100, 1, 'historia')
                    """);
            statement.executeUpdate("""
                    INSERT INTO notifications_aud (id, rev, type, message, recipient_id)
                    VALUES (100, 100, 'PROFILE_REPLY', 'Mensaje anterior', 100)
                    """);

            Flyway upgraded = Flyway.configure().dataSource(url, "sa", "").load();
            upgraded.migrate();
            upgraded.validate();
            for (String table : new String[] {"notifications", "notifications_aud"}) {
                try (var rows = statement.executeQuery(
                        "SELECT message, target_profile_username FROM " + table + " WHERE id = 100")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getString(1)).isEqualTo("Mensaje anterior");
                    assertThat(rows.getString(2)).isNull();
                    assertThat(rows.next()).isFalse();
                }
            }
            statement.executeUpdate("""
                    UPDATE notifications SET target_profile_username = 'duena_real' WHERE id = 100
                    """);
            try (var rows = statement.executeQuery("""
                    SELECT target_profile_username FROM notifications WHERE id = 100
                    """)) {
                assertThat(rows.next()).isTrue();
                assertThat(rows.getString(1)).isEqualTo("duena_real");
            }
        }
    }
}
