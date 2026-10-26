package com.serenity.forum.observability;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Lifetime count of the CSP violation reports the browser sent (B-81), by
 * directive, for {@code GET /api/metrics}: an alert on a sudden rise is how the
 * team learns of an injection attempt or a broken policy without reading logs.
 *
 * <p>The directive comes from an anonymous request body, so it is never used
 * as a label verbatim: only the directives the policy actually declares get
 * their own series and everything else is {@code other}. Otherwise a visitor
 * could create one series per request and exhaust the exposition.
 */
@Component
public class CspReportMetrics {

    static final String OTHER = "other";

    /** Directives of the SPA policy ({@code deploy/nginx}) plus the ones browsers report in their place. */
    private static final Set<String> KNOWN = Set.of(
            "default-src", "script-src", "script-src-elem", "script-src-attr", "style-src", "style-src-elem",
            "style-src-attr", "img-src", "font-src", "connect-src", "manifest-src", "worker-src", "frame-src",
            "object-src", "base-uri", "form-action", "frame-ancestors", "require-trusted-types-for",
            "trusted-types", "media-src", "child-src");

    private final Map<String, AtomicLong> reports = new ConcurrentHashMap<>();

    /** Counts one report; {@code directive} may be any text and is folded onto the known set. */
    public void record(String directive) {
        reports.computeIfAbsent(label(directive), ignored -> new AtomicLong()).incrementAndGet();
    }

    /** Reports per directive label, sorted so the exposition is stable. */
    public Map<String, Long> reports() {
        Map<String, Long> snapshot = new TreeMap<>();
        reports.forEach((directive, count) -> snapshot.put(directive, count.get()));
        return snapshot;
    }

    static String label(String directive) {
        if (directive == null) {
            return OTHER;
        }
        // "script-src 'self'" (violated-directive) → "script-src".
        int space = directive.indexOf(' ');
        String name = (space < 0 ? directive : directive.substring(0, space)).trim().toLowerCase();
        return KNOWN.contains(name) ? name : OTHER;
    }
}
