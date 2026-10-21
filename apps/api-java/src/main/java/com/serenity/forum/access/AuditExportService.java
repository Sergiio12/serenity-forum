package com.serenity.forum.access;

import com.serenity.forum.common.BadRequestException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;

/**
 * Reads the security trail for the offline audit console: filtered queries and
 * a linear NDJSON rendering of the rows.
 *
 * <p>The NDJSON contract is deliberately dumb — one JSON object per line with
 * the same field names as {@link AuditDto} — so any tool (today the Python
 * desktop console in {@code tools/audit-viewer}, tomorrow anything else) can
 * consume a dump without speaking Spring.
 */
@Service
public class AuditExportService {

    /** Rows returned when the caller does not ask for a specific window. */
    public static final int DEFAULT_LIMIT = 1000;

    /** Hard ceiling: a dump is an investigation aid, not a backup. */
    public static final int MAX_LIMIT = 20000;

    private final AuditEntryRepository entries;

    public AuditExportService(AuditEntryRepository entries) {
        this.entries = entries;
    }

    /**
     * Filtered slice of the trail, newest first.
     *
     * @param actor  exact username, or {@code null} for every actor
     * @param action exact action code, or {@code null} for every action
     * @param since  inclusive lower bound, or {@code null}
     * @param until  inclusive upper bound, or {@code null}
     * @param limit  rows to return; clamped to {@link #MAX_LIMIT}
     */
    public List<AuditEntry> query(String actor, String action, Instant since, Instant until, int limit) {
        if (since != null && until != null && since.isAfter(until)) {
            throw new BadRequestException("el inicio del rango no puede ser posterior al final");
        }
        int size = Math.min(Math.max(limit, 1), MAX_LIMIT);
        return entries.search(blankToNull(actor), blankToNull(action), since, until, PageRequest.of(0, size));
    }

    /**
     * How many entries each action has produced, busiest first.
     */
    public List<AuditActionDto> actions() {
        return entries.actionHistogram().stream()
                .map(row -> new AuditActionDto((String) row[0], ((Number) row[1]).longValue()))
                .toList();
    }

    /**
     * Renders the rows as NDJSON (one compact object per line, trailing
     * newline included). Empty input renders as an empty body.
     */
    public String toNdjson(List<AuditEntry> rows) {
        StringBuilder out = new StringBuilder(rows.size() * 160);
        for (AuditEntry entry : rows) {
            out.append("{\"id\":").append(entry.getId())
                    .append(",\"actor\":").append(jsonString(entry.getActor()))
                    .append(",\"action\":").append(jsonString(entry.getAction()))
                    .append(",\"detail\":").append(jsonString(entry.getDetail()))
                    .append(",\"createdAt\":").append(jsonString(entry.getCreatedAt().toString()))
                    .append("}\n");
        }
        return out.toString();
    }

    /**
     * Parses an ISO-8601 instant parameter, rejecting anything else with a 400
     * instead of a stack trace.
     */
    public static Instant parseInstant(String raw, String field) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new BadRequestException("{0} debe ser una fecha ISO-8601 (ej. 2026-09-01T00:00:00Z)", field);
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /**
     * Quotes a value as a JSON string. Handles the escape sequences a JSON
     * reader demands plus every C0 control character, so a crafted username or
     * detail can never break the one-object-per-line shape of the dump.
     */
    static String jsonString(String value) {
        if (value == null) {
            return "null";
        }
        StringBuilder out = new StringBuilder(value.length() + 2).append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) {
                        out.append(String.format("\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
                }
            }
        }
        return out.append('"').toString();
    }
}
