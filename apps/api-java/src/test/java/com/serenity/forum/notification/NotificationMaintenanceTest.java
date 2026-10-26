package com.serenity.forum.notification;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The bell forgets: read, dismissed and stale notifications leave with their revision rows (S-80). */
class NotificationMaintenanceTest extends BaseIntegrationTest {

    @Autowired
    private NotificationMaintenance maintenance;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void readDismissedAndStaleNotificationsArePrunedTheRestStay() throws Exception {
        String recipient = registerNamed("bellowner");
        String recipientToken = login(recipient, "Serenidad123");
        // Four followers ring the bell four times.
        List<String> followers = List.of("bellfan1", "bellfan2", "bellfan3", "bellfan4");
        for (String prefix : followers) {
            String follower = login(registerNamed(prefix), "Serenidad123");
            postAs("/api/members/" + recipient + "/follow", follower, null).andExpect(status().isCreated());
        }
        List<Long> ids = jdbc.queryForList("select n.id from notifications n join users u on u.id = n.recipient_id "
                + "where u.username = ? order by n.id", Long.class, recipient);
        assertThat(ids).hasSize(4);
        Instant now = Instant.now();

        // #1 read long ago, #2 dismissed long ago, #3 unread but ancient, #4 read yesterday (stays).
        postAs("/api/notifications/" + ids.get(0) + "/read", recipientToken, null).andExpect(status().isOk());
        deleteAs("/api/notifications/" + ids.get(1), recipientToken).andExpect(status().isNoContent());
        postAs("/api/notifications/" + ids.get(3) + "/read", recipientToken, null).andExpect(status().isOk());
        backdate("update notifications set read_at = ? where id = ?",
                now.minus(NotificationMaintenance.READ_RETENTION).minus(Duration.ofDays(1)), ids.get(0));
        backdate("update notifications set deleted_at = ? where id = ?",
                now.minus(NotificationMaintenance.DISMISSED_RETENTION).minus(Duration.ofDays(1)), ids.get(1));
        backdate("update notifications set created_at = ? where id = ?",
                now.minus(NotificationMaintenance.UNREAD_RETENTION).minus(Duration.ofDays(1)), ids.get(2));
        backdate("update notifications set read_at = ? where id = ?", now.minus(Duration.ofDays(1)), ids.get(3));

        assertThat(maintenance.pruneAt(now)).isEqualTo(3);

        List<Long> left = jdbc.queryForList("select id from notifications where id in (?, ?, ?, ?)", Long.class,
                ids.get(0), ids.get(1), ids.get(2), ids.get(3));
        assertThat(left).containsExactly(ids.get(3));
        Integer history = jdbc.queryForObject("select count(*) from notifications_aud where id in (?, ?, ?)",
                Integer.class, ids.get(0), ids.get(1), ids.get(2));
        assertThat(history).isZero();
        // Idempotent: nothing else qualifies on a second pass.
        assertThat(maintenance.pruneAt(now)).isZero();
    }

    private void backdate(String sql, Instant when, long id) {
        jdbc.update(sql, Timestamp.from(when), id);
    }
}
