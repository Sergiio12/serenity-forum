package com.serenity.forum.user;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * S-90: the sign-in alerts written before v2.187.0 kept the full address in
 * the security trail, for good; the retention window of the login history
 * now reaches them too.
 */
class LoginIpMaintenanceTest extends BaseIntegrationTest {

    private static final String OLD_WORDING = "Inicio de sesión desde una dirección no vista antes: 203.0.113.9";

    @Autowired
    private LoginIpMaintenance maintenance;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    @DisplayName("an alert older than the retention forgets its address; a recent one and the new wording stay")
    void expiredAlertsForgetTheirAddress() throws Exception {
        String username = registerNamed("rastro");
        Instant now = Instant.now();
        long stale = insert(username, OLD_WORDING, now.minus(Duration.ofDays(91)));
        long fresh = insert(username, OLD_WORDING, now.minus(Duration.ofDays(89)));
        long coarse = insert(username, "Inicio de sesión desde una dirección no vista antes, en la red 203.0.113.0/24",
                now.minus(Duration.ofDays(200)));

        assertThat(maintenance.purgeExpiredAt(now)).isEqualTo(1);

        assertThat(detail(stale)).isEqualTo(LoginIpMaintenance.EXPIRED_DETAIL).doesNotContain("203.0.113.9");
        assertThat(detail(fresh)).isEqualTo(OLD_WORDING);
        assertThat(detail(coarse)).contains("203.0.113.0/24");
        // Idempotent: the rewritten row no longer qualifies.
        assertThat(maintenance.purgeExpiredAt(now)).isZero();
    }

    private long insert(String actor, String detail, Instant createdAt) {
        jdbc.update("insert into audit_log (actor, action, detail, created_at, updated_at) values (?, ?, ?, ?, ?)",
                actor, "login_new_address", detail, Timestamp.from(createdAt), Timestamp.from(createdAt));
        return jdbc.queryForObject("select max(id) from audit_log where actor = ?", Long.class, actor);
    }

    private String detail(long id) {
        return jdbc.queryForObject("select detail from audit_log where id = ?", String.class, id);
    }
}
