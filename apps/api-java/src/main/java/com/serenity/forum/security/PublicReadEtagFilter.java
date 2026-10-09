package com.serenity.forum.security;

import java.util.List;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.ShallowEtagHeaderFilter;

/**
 * Conditional requests for the public reads: an {@code ETag} on the way out,
 * and a {@code 304 Not Modified} without a body when the client sends the same
 * one back in {@code If-None-Match}.
 *
 * <p>A forum is read far more than it is written, and the same listings are
 * fetched again and again by the same browsers: the category page, the thread
 * list, the tags, the trophies, the feed. The bodies now travel compressed
 * (2.33.0), and this is the next saving on top of it — when nothing changed,
 * nothing travels at all except a status line. The database is still queried,
 * because this is a shallow tag computed from the rendered body; the saving is
 * on the wire and in the client, not on the server.
 *
 * <p><strong>Only the public reads</strong>, and the reason is worth stating
 * precisely because the obvious one is wrong. A shallow tag is <em>not</em> a
 * cross-account risk: the body is rendered afresh for whoever is asking and only
 * then hashed, so a browser presenting another account's tag gets a 304 only if
 * the two bodies are byte-for-byte the same — in which case serving the cached
 * one is correct. The scope is narrow for a different reason: the public
 * listings are what every visitor fetches again and again and where the bodies
 * are large, so that is where a 304 pays; the private reads are polled with
 * small bodies where the saving would be a few hundred bytes, and a smaller
 * surface is easier to reason about and to widen later with evidence than to
 * shrink after the fact. The prefixes below are the anonymous {@code GET}
 * allow-list of {@code SecurityConfig}; keep the two aligned when a route
 * changes hands.
 *
 * <p>Two things the base class already guarantees, checked against its
 * bytecode rather than assumed: it declines when the response carries
 * {@code Cache-Control: no-store} (the {@code /api/auth/} prefix is excluded
 * here anyway), and the SSE stream never reaches it because MVC disables
 * content caching for emitters. Weak tags ({@code W/"…"}) are emitted so the
 * compressed and the plain representation of the same body are, correctly,
 * considered equivalent; Tomcat refuses to compress a response with a strong
 * one.
 */
@Component
public class PublicReadEtagFilter extends ShallowEtagHeaderFilter {

    /**
     * Path prefixes whose {@code GET} is anonymous in the security rules. The
     * routes about the signed-in member ({@code /api/members/me…}) are excluded
     * explicitly below, because they share the members prefix; the permalink
     * lookup ({@code /api/posts/{id}/location}) is added explicitly, because the
     * rest of the posts prefix is writes.
     */
    static final List<String> PUBLIC_READ_PREFIXES = List.of(
            "/api/categories", "/api/threads", "/api/members", "/api/search", "/api/whats-new",
            "/api/trophies", "/api/stats", "/api/health", "/api/prefixes", "/api/tags", "/api/presence",
            "/api/feed", "/api/events", "/api/site");

    public PublicReadEtagFilter() {
        setWriteWeakETag(true);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !isPublicRead(request.getMethod(), request.getRequestURI());
    }

    /** Whether the path is one of the anonymous reads — the only ones tagged. */
    static boolean isPublicRead(String method, String path) {
        if (!HttpMethod.GET.matches(method) && !HttpMethod.HEAD.matches(method)) {
            return false;
        }
        if (path.equals("/api/members/me") || path.startsWith("/api/members/me/")) {
            return false;
        }
        // The watch list and the per-viewer watch state share the tags prefix
        // but answer about the caller.
        if (path.equals("/api/tags/watched") || (path.startsWith("/api/tags/") && path.endsWith("/watch"))) {
            return false;
        }
        if (path.startsWith("/api/posts/") && (path.endsWith("/location") || path.endsWith("/reactions"))) {
            return true;
        }
        for (String prefix : PUBLIC_READ_PREFIXES) {
            if (path.equals(prefix) || path.startsWith(prefix + "/")) {
                return true;
            }
        }
        return false;
    }
}
