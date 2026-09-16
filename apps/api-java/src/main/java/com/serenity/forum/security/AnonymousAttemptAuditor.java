package com.serenity.forum.security;

import com.serenity.forum.access.AuditService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Feeds the admin security trail with the requests that reach protected
 * endpoints without a session. There is no username to stamp —that is the
 * point of the requirement— so the actor column carries {@code anónimo} and
 * the client address lands in the detail together with the attempted method
 * and path.
 *
 * <p>A scraper would otherwise flood the table with one row per request, so
 * the same address/method/path combination is written at most once per
 * window; the noise beyond that still stays available in the system log,
 * where every rejection of the security chain is captured.</p>
 */
@Component
public class AnonymousAttemptAuditor {

    /** Label written in the actor column when nobody is behind the request. */
    public static final String ANONYMOUS_ACTOR = "anónimo";

    /** The audit action name, matched against the admin security trail. */
    public static final String ACTION = "request_unauthenticated";

    private static final Duration DEFAULT_WINDOW = Duration.ofSeconds(60);
    private static final int EVICT_ABOVE = 10_000;

    private final AuditService audit;
    private final Clock clock;
    private final Duration window;
    private final Map<String, Instant> recorded = new ConcurrentHashMap<>();

    @Autowired
    public AnonymousAttemptAuditor(AuditService audit) {
        this(audit, Clock.systemUTC(), DEFAULT_WINDOW);
    }

    /** Full constructor, package-private so tests own the clock and window. */
    AnonymousAttemptAuditor(AuditService audit, Clock clock, Duration window) {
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
        audit.record(ANONYMOUS_ACTOR, ACTION,
                "ip=" + ip + " · " + request.getMethod() + ' ' + request.getRequestURI() + destiny);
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
