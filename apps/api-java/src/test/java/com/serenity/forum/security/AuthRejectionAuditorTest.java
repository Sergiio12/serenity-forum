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
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The guest rejection trail: one audit row per address/method/path and
 * window, the address always in the detail and the dedupe relaxing as soon
 * as the window elapses.
 */
class AuthRejectionAuditorTest {

    private static final Duration WINDOW = Duration.ofSeconds(60);

    /** Audit sink that keeps the calls instead of touching the database. */
    private static final class RecordingAudit extends AuditService {

        private final List<String> actors = new ArrayList<>();
        private final List<String> actions = new ArrayList<>();
        private final List<String> details = new ArrayList<>();

        RecordingAudit() {
            super(null, null);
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

    private AuthRejectionAuditor auditor() {
        audit = new RecordingAudit();
        return new AuthRejectionAuditor(audit, Clock.fixed(now, ZoneOffset.UTC), WINDOW);
    }

    private static MockHttpServletRequest request(String method, String uri, String ip) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, uri);
        request.setRemoteAddr(ip);
        return request;
    }

    @Test
    void anonymousRejectionLandsWithTheAddressInTheDetail() {
        AuthRejectionAuditor auditor = auditor();
        auditor.record(request("DELETE", "/api/admin/users/nube", "203.0.113.7"));

        assertThat(audit.actors).containsExactly(AuthRejectionAuditor.ANONYMOUS_ACTOR);
        assertThat(audit.actions).containsExactly(AuthRejectionAuditor.ACTION_ANONYMOUS);
        assertThat(audit.details).containsExactly("ip=203.0.113.7 · DELETE /api/admin/users/nube "
                + "→ el visitante es reconducido al inicio de sesión");
    }

    @Test
    void sameGuestSameVerbSamePathIsWrittenOncePerWindow() {
        AuthRejectionAuditor auditor = auditor();
        MockHttpServletRequest attempt = request("POST", "/api/threads", "198.51.100.4");

        auditor.record(attempt);
        auditor.record(attempt);
        auditor.record(attempt);

        assertThat(audit.actions).hasSize(1);
    }

    @Test
    void differentEndpointsAndAddressesAreWrittenSeparately() {
        AuthRejectionAuditor auditor = auditor();

        auditor.record(request("POST", "/api/threads", "198.51.100.4"));
        auditor.record(request("DELETE", "/api/threads/9", "198.51.100.4"));
        auditor.record(request("POST", "/api/threads", "203.0.113.7"));

        assertThat(audit.actions).hasSize(3);
    }

    @Test
    void readsOfAnonymousBrowsingDoNotMentionAnyRedirect() {
        AuthRejectionAuditor auditor = auditor();
        auditor.record(request("GET", "/api/notifications", "198.51.100.7"));
        assertThat(audit.details).containsExactly("ip=198.51.100.7 · GET /api/notifications");
    }

    @Test
    void withoutDeclaredProxiesTheForwardedHeaderIsIgnored() {
        AuthRejectionAuditor auditor = auditor();
        MockHttpServletRequest attempt = request("PUT", "/api/site", "10.0.0.9");
        attempt.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.9");

        withTrustedProxies(0, () -> auditor.record(attempt));

        // The header is written by the caller: believing its leftmost entry let
        // anybody choose the address the trail records.
        assertThat(audit.details).containsExactly("ip=10.0.0.9 · PUT /api/site "
                + "→ el visitante es reconducido al inicio de sesión");
    }

    @Test
    void withTwoDeclaredProxiesTheOuterRecordedAddressWins() {
        AuthRejectionAuditor auditor = auditor();
        // Dos proxies de confianza: el exterior vio al cliente (203.0.113.9) y el
        // interior vio al exterior (10.0.0.9); el par de la aplicación es el segundo.
        MockHttpServletRequest attempt = request("PUT", "/api/site", "10.0.0.1");
        attempt.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.9");

        withTrustedProxies(2, () -> auditor.record(attempt));

        assertThat(audit.details).containsExactly("ip=203.0.113.9 · PUT /api/site "
                + "→ el visitante es reconducido al inicio de sesión");
    }


    @Test
    void forbiddenRejectionNamesTheAccountAndTheAddress() {
        AuthRejectionAuditor auditor = auditor();
        withPrincipal("nube", () -> {
            auditor.recordForbidden(request("GET", "/api/system/events", "203.0.113.7"));
        });

        assertThat(audit.actors).containsExactly("nube");
        assertThat(audit.actions).containsExactly(AuthRejectionAuditor.ACTION_FORBIDDEN);
        assertThat(audit.details.get(0)).isEqualTo("ip=203.0.113.7 · GET /api/system/events");
    }

    @Test
    void forbiddenRejectionIsDedupedPerActorMethodAndPath() {
        AuthRejectionAuditor auditor = auditor();
        withPrincipal("nube", () -> {
            auditor.recordForbidden(request("GET", "/api/system/events", "203.0.113.7"));
            auditor.recordForbidden(request("GET", "/api/system/events", "203.0.113.7"));
        });

        assertThat(audit.actors).hasSize(1);
    }

    @Test
    void forbiddenRejectionWithoutASessionWritesNothing() {
        AuthRejectionAuditor auditor = auditor();
        auditor.recordForbidden(request("GET", "/api/system/events", "203.0.113.7"));

        assertThat(audit.actors).isEmpty();
    }

    /** Runs the body under a declared proxy chain and leaves the policy as it was. */
    private static void withTrustedProxies(int hops, Runnable body) {
        int previous = ClientIp.trustedProxyHops();
        ClientIp.trustProxyHops(hops);
        try {
            body.run();
        } finally {
            ClientIp.trustProxyHops(previous);
        }
    }

    /** Runs the body with a named session and always leaves the context clean. */
    private static void withPrincipal(String name, Runnable body) {
        try {
            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken(name, "n/a", List.of()));
            body.run();
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
