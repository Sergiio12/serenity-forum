package com.serenity.forum.security;

import com.serenity.forum.access.AuditService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Feeds the admin security trail with the requests rejected by the security
 * chain. An anonymous hit has no username to stamp —that is the point of
 * the requirement— so the actor column carries {@code anónimo}; a denied
 * authenticated request names the account instead. The client address lands
 * in the detail together with the attempted method and path.
 *
 * <p>A scraper would otherwise flood the table with one row per request, so
 * the same address/method/path combination is written at most once per
 * window; the noise beyond that still stays available in the system log,
 * where every rejection of the security chain is captured.</p>
 */
@Component
public class AuthRejectionAuditor {

    /** Label written in the actor column when nobody is behind the request. */
    public static final String ANONYMOUS_ACTOR = "anónimo";

    /** Audit action for anonymous hits, matched in the admin security trail. */
    public static final String ACTION_ANONYMOUS = "request_unauthenticated";

    /** Audit action for denied authenticated hits, matched in the admin trail. */
    public static final String ACTION_FORBIDDEN = "request_forbidden";

    private static final Duration DEFAULT_WINDOW = Duration.ofSeconds(60);
    private static final int EVICT_ABOVE = 10_000;

    private final AuditService audit;
    private final Clock clock;
    private final Duration window;
    private final Map<String, Instant> recorded = new ConcurrentHashMap<>();

    @Autowired
    public AuthRejectionAuditor(AuditService audit) {
        this(audit, Clock.systemUTC(), DEFAULT_WINDOW);
    }

    /** Full constructor, package-private so tests own the clock and window. */
    AuthRejectionAuditor(AuditService audit, Clock clock, Duration window) {
        this.audit = audit;
        this.clock = clock;
        this.window = window;
    }

    /**
     * Writes one audit row per address/method/path and window while a guest is
     * rejected by the authentication entry point.
     */
    public void record(HttpServletRequest request) {
        String ip = ClientIp.of(request);
        String key = ip + '|' + request.getMethod() + '|' + request.getRequestURI();
        if (!firstInWindow(key)) {
            return;
        }
        String destiny = "GET".equals(request.getMethod())
                ? ""
                : " → el visitante es reconducido al inicio de sesión";
        audit.record(ANONYMOUS_ACTOR, ACTION_ANONYMOUS,
                "ip=" + ip + " · " + request.getMethod() + ' ' + request.getRequestURI() + destiny);
    }

    /**
     * Writes one audit row per actor/method/path and window while the access
     * denied handler rejects an authenticated request. Both lanes of the
     * unified journal then carry who tried, from where and against what —
     * correlated with the 403 already captured in the system log.
     */
    public void recordForbidden(HttpServletRequest request) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || "anonymousUser".equals(auth.getName())) {
            return;
        }
        String ip = ClientIp.of(request);
        String key = auth.getName() + '|' + request.getMethod() + '|' + request.getRequestURI();
        if (!firstInWindow(key)) {
            return;
        }
        audit.record(auth.getName(), ACTION_FORBIDDEN,
                "ip=" + ip + " · " + request.getMethod() + ' ' + request.getRequestURI());
    }

    /**
     * True the first time the key shows up and again once the window has
     * elapsed. A rare lost race may double a row inside the same second: an
     * audit table prefers a duplicate over a missing entry.
     */
    private boolean firstInWindow(String key) {
        Instant now = clock.instant();
        Instant previous = recorded.putIfAbsent(key, now);
        if (previous == null) {
            sweepStale(now);
            return true;
        }
        if (now.isBefore(previous.plus(window))) {
            return false;
        }
        recorded.replace(key, previous, now);
        return true;
    }

    /** Drops the windows that already elapsed so the map stays bounded. */
    private void sweepStale(Instant now) {
        if (recorded.size() <= EVICT_ABOVE) {
            return;
        }
        recorded.values().removeIf(past -> now.isAfter(past.plus(window)));
    }
}
