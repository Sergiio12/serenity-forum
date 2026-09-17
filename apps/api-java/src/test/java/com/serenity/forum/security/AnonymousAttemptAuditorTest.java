package com.serenity.forum.security;

import com.serenity.forum.access.AuditService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The guest rejection trail: one audit row per address/method/path and
 * window, the address always in the detail and the dedupe relaxing as soon
 * as the window elapses.
 */
class AnonymousAttemptAuditorTest {

    private static final Duration WINDOW = Duration.ofSeconds(60);

    /** Audit sink that keeps the calls instead of touching the database. */
    private static final class RecordingAudit extends AuditService {

        private final List<String> actors = new ArrayList<>();
        private final List<String> actions = new ArrayList<>();
        private final List<String> details = new ArrayList<>();

        RecordingAudit() {
            super(null);
        }

        @Override
        public void record(String actor, String action, String detail) {
            actors.add(actor);
            actions.add(action);
            details.add(detail);
        }
    }

    private RecordingAudit audit;
    private Instant now = Instant.parse("2026-09-16T10:00:00Z");

    private AnonymousAttemptAuditor auditor() {
        audit = new RecordingAudit();
        return new AnonymousAttemptAuditor(audit, Clock.fixed(now, ZoneOffset.UTC), WINDOW);
    }

    private static MockHttpServletRequest request(String method, String uri, String ip) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, uri);
        request.setRemoteAddr(ip);
        return request;
    }

    @Test
    void anonymousRejectionLandsWithTheAddressInTheDetail() {
        AnonymousAttemptAuditor auditor = auditor();
        auditor.record(request("DELETE", "/api/admin/users/nube", "203.0.113.7"));

        assertThat(audit.actors).containsExactly(AnonymousAttemptAuditor.ANONYMOUS_ACTOR);
        assertThat(audit.actions).containsExactly(AnonymousAttemptAuditor.ACTION);
        assertThat(audit.details).containsExactly("ip=203.0.113.7 · DELETE /api/admin/users/nube "
                + "→ el visitante es reconducido al inicio de sesión");
    }

    @Test
    void sameGuestSameVerbSamePathIsWrittenOncePerWindow() {
        AnonymousAttemptAuditor auditor = auditor();
        MockHttpServletRequest attempt = request("POST", "/api/threads", "198.51.100.4");

        auditor.record(attempt);
        auditor.record(attempt);
        auditor.record(attempt);

        assertThat(audit.actions).hasSize(1);
    }

    @Test
    void differentEndpointsAndAddressesAreWrittenSeparately() {
        AnonymousAttemptAuditor auditor = auditor();

        auditor.record(request("POST", "/api/threads", "198.51.100.4"));
        auditor.record(request("DELETE", "/api/threads/9", "198.51.100.4"));
        auditor.record(request("POST", "/api/threads", "203.0.113.7"));

        assertThat(audit.actions).hasSize(3);
    }

    @Test
    void readsOfAnonymousBrowsingDoNotMentionAnyRedirect() {
        AnonymousAttemptAuditor auditor = auditor();
        auditor.record(request("GET", "/api/notifications", "198.51.100.7"));
        assertThat(audit.details).containsExactly("ip=198.51.100.7 · GET /api/notifications");
    }

    @Test
    void forwardedAddressWinsOverTheTcpPeer() {
        AnonymousAttemptAuditor auditor = auditor();
        MockHttpServletRequest attempt = request("PUT", "/api/site", "10.0.0.9");
        attempt.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.9");

        auditor.record(attempt);

        assertThat(audit.details).containsExactly("ip=203.0.113.9 · PUT /api/site "
                + "→ el visitante es reconducido al inicio de sesión");
    }
}
