package com.serenity.forum.observability;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.RateLimitedException;
import com.serenity.forum.security.ClientIp;
import com.serenity.forum.security.RateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

/**
 * Where the browser tells us a Content-Security-Policy violation happened in
 * the SPA (B-81). nginx points {@code report-uri} at this route, so an XSS
 * attempt that the policy or Trusted Types stopped (S-04, S-50) leaves a trace
 * on the server instead of only in the console of whoever suffered it; a
 * regression of the policy itself shows up the same way.
 *
 * <p>Anonymous by nature (the visitor may not have a session), hence the
 * precautions: the body is capped at {@link #MAX_BODY_BYTES}, each address may
 * file {@link #REPORTS_PER_HOUR} reports an hour, only the fields that explain
 * the violation are kept, every URL loses its query string and fragment (the
 * mail links carry tokens there) and nothing is stored: the report becomes a
 * WARN line, a technical signal and a counter per directive
 * ({@code serenity_csp_reports_total}), which already have retention rules.
 *
 * <p>Both shapes are accepted: the legacy {@code application/csp-report}
 * object ({@code {"csp-report": {...}}}) and the Reporting API array
 * ({@code [{"type":"csp-violation","body":{...}}]}). Unknown shapes are
 * acknowledged and dropped.
 */
@RestController
@RequestMapping("/api/csp-report")
public class CspReportController {

    private static final Logger log = LoggerFactory.getLogger(CspReportController.class);

    /** A violation report is a few hundred bytes; anything bigger is not one. */
    static final int MAX_BODY_BYTES = 2048;
    /** Per address and hour. A real page breaks in one or two directives, not thirty. */
    static final int REPORTS_PER_HOUR = 30;
    /** Reports taken from a single Reporting API batch. */
    static final int MAX_REPORTS_PER_BODY = 5;
    private static final int MAX_FIELD = 200;
    private static final Duration WINDOW = Duration.ofHours(1);

    private final ObjectMapper objectMapper;
    private final RateLimiter limiter;
    private final TechIncidentRecorder incidents;
    private final CspReportMetrics metrics;

    public CspReportController(ObjectMapper objectMapper, RateLimiter limiter, TechIncidentRecorder incidents,
            CspReportMetrics metrics) {
        this.objectMapper = objectMapper;
        this.limiter = limiter;
        this.incidents = incidents;
        this.metrics = metrics;
    }

    /**
     * Acknowledges a report. 204 whatever the content (the browser does nothing
     * with the answer), 413 past the size cap, 429 past the per-address rate.
     */
    @PostMapping(consumes = {"application/csp-report", "application/reports+json", "application/json"})
    public ResponseEntity<Void> receive(HttpServletRequest request, @RequestBody(required = false) byte[] body) {
        if (body != null && body.length > MAX_BODY_BYTES) {
            return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).build();
        }
        if (!limiter.tryAcquire("csp|" + ClientIp.of(request), REPORTS_PER_HOUR, WINDOW)) {
            throw new RateLimitedException("Demasiados informes de política desde esta dirección.", WINDOW);
        }
        for (Violation violation : parse(body)) {
            String message = "CSP: " + violation.directive() + " ← " + violation.blocked();
            String detail = "documento=" + violation.document() + " origen=" + violation.source()
                    + (violation.line() == null ? "" : ":" + violation.line())
                    + " disposición=" + violation.disposition()
                    + " agente=" + clean(request.getHeader("User-Agent"));
            log.warn("{} ({})", message, detail);
            incidents.record("WARN", "csp", message, detail);
            metrics.record(violation.directive());
        }
        return ResponseEntity.noContent().build();
    }

    /** The violations a body describes, at most {@link #MAX_REPORTS_PER_BODY}; empty when it is not a report. */
    List<Violation> parse(byte[] body) {
        List<Violation> found = new ArrayList<>();
        if (body == null || body.length == 0) {
            return found;
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(new String(body, StandardCharsets.UTF_8));
        } catch (IOException e) {
            return found;
        }
        if (root.isArray()) {
            for (JsonNode item : root) {
                if (found.size() == MAX_REPORTS_PER_BODY) {
                    break;
                }
                if ("csp-violation".equals(item.path("type").asText()) && item.path("body").isObject()) {
                    found.add(fromReportingApi(item.path("body")));
                }
            }
        } else if (root.path("csp-report").isObject()) {
            found.add(fromLegacy(root.path("csp-report")));
        }
        return found;
    }

    private static Violation fromLegacy(JsonNode report) {
        String directive = text(report, "effective-directive");
        if (directive.isEmpty()) {
            directive = text(report, "violated-directive");
        }
        return new Violation(directive, stripQuery(text(report, "blocked-uri")),
                stripQuery(text(report, "document-uri")), stripQuery(text(report, "source-file")),
                number(report, "line-number"), text(report, "disposition"));
    }

    private static Violation fromReportingApi(JsonNode body) {
        return new Violation(text(body, "effectiveDirective"), stripQuery(text(body, "blockedURL")),
                stripQuery(text(body, "documentURL")), stripQuery(text(body, "sourceFile")),
                number(body, "lineNumber"), text(body, "disposition"));
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isValueNode() ? clean(value.asText()) : "";
    }

    private static Integer number(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isNumber() ? value.asInt() : null;
    }

    /** Printable, single-line and bounded: this ends up in a log and a console. */
    private static String clean(String value) {
        if (value == null) {
            return "";
        }
        String printable = value.replaceAll("[\\p{Cntrl}]", " ").trim();
        return printable.length() > MAX_FIELD ? printable.substring(0, MAX_FIELD) + "…" : printable;
    }

    /** A URL without what may identify the person: the query string and the fragment. */
    private static String stripQuery(String url) {
        int cut = url.length();
        int query = url.indexOf('?');
        int fragment = url.indexOf('#');
        if (query >= 0) {
            cut = Math.min(cut, query);
        }
        if (fragment >= 0) {
            cut = Math.min(cut, fragment);
        }
        return url.substring(0, cut);
    }

    /** One violation, already reduced to what explains it. */
    record Violation(String directive, String blocked, String document, String source, Integer line,
            String disposition) {
    }
}
