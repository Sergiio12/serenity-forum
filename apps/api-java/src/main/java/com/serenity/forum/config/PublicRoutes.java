package com.serenity.forum.config;

import org.springframework.util.AntPathMatcher;

/**
 * The routes an anonymous request may call, as {@code SecurityConfig} grants
 * them and as the OpenAPI document reports them. One list, two readers:
 * a route added here is both open and documented as open.
 */
public final class PublicRoutes {

    /** Read-only routes that are public on GET only. */
    public static final String[] PUBLIC_GET = {
        "/api/categories/**", "/api/threads/**", "/api/members/**", "/api/search", "/api/whats-new",
        "/api/trophies/**", "/api/stats", "/api/health", "/api/health/ready", "/api/prefixes", "/api/tags/**",
        "/api/presence/**", "/api/feed/**", "/api/events/**", "/api/site",
        // A permalink is followed, and the reactions of a message read, by
        // anyone the thread is public to; both answers apply the same
        // visibility as the thread.
        "/api/posts/*/location", "/api/posts/*/reactions",
        // Operator doors, not member ones: /api/metrics opens with the token
        // of serenity.metrics.token (checked by its controller, 404 when none
        // is configured) and the OpenAPI document is the public contract of
        // routes this repository already publishes in docs/API.md.
        "/api/metrics", "/api/openapi.json",
    };

    /**
     * Routes that are public on every method (sign-in, sign-up, the SSE stream,
     * and the two links inside the digest mails, which carry their own signed
     * token and must work on a device without a session).
     */
    public static final String[] PUBLIC_ANY = {
        "/api/auth/register", "/api/auth/login", "/api/auth/login/verify", "/api/auth/login/passkey/options",
        "/api/auth/login/passkey", "/api/auth/username-available",
        "/api/auth/verify-email", "/api/auth/password-reset", "/api/auth/password-reset/confirm",
        "/api/auth/change-email/confirm",
        "/api/notifications/stream", "/api/search/quick", "/api/digest/confirm", "/api/digest/unsubscribe",
        // The browser files CSP violation reports without a session (B-81).
        "/api/csp-report",
    };

    /**
     * Routes under the public prefixes that are nevertheless about the signed-in
     * account and therefore require a token on every method.
     */
    public static final String[] ALWAYS_AUTHENTICATED = {
        "/api/members/me", "/api/members/me/**", "/api/tags/watched",
    };

    /**
     * Prefixes of the staff consoles. {@code StaffConsoleInterceptor} refuses
     * at the perimeter whoever is neither staff nor holder of a delegated
     * permission, before any handler binds its arguments; every handler then
     * asks for its granular permission. {@code StaffPerimeterTest} walks all
     * the routes mapped here (S-27).
     */
    public static final String[] STAFF_PREFIXES = {
            "/api/admin/**",
            "/api/moderation/**"
    };

    private static final AntPathMatcher MATCHER = new AntPathMatcher();

    private PublicRoutes() {
        // Constants only.
    }

    /** Whether a path template belongs to the staff consoles. */
    public static boolean isStaffOnly(String pathTemplate) {
        return matchesAny(STAFF_PREFIXES, pathTemplate);
    }

    /**
     * Whether a request of this method to this path template (as written in a
     * controller, {@code /api/threads/{id}}) is served without a token.
     */
    public static boolean isPublic(String method, String pathTemplate) {
        if (matchesAny(ALWAYS_AUTHENTICATED, pathTemplate)) {
            return false;
        }
        if (matchesAny(PUBLIC_ANY, pathTemplate)) {
            return true;
        }
        return "GET".equalsIgnoreCase(method) && matchesAny(PUBLIC_GET, pathTemplate);
    }

    private static boolean matchesAny(String[] patterns, String path) {
        for (String pattern : patterns) {
            if (MATCHER.match(pattern, path)) {
                return true;
            }
        }
        return false;
    }
}
