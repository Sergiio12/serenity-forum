package com.serenity.forum.event;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.time.format.DateTimeFormatter;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;

import com.serenity.forum.common.i18n.ServerMessages;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Renders the public community calendar as an RFC 5545 iCalendar feed.
 *
 * <p>The feed is deliberately bounded to events that are in progress or start
 * during the following year. Cancelled entries remain in that window so a
 * subscribed calendar can remove them without the operator having to send a
 * separate notification.</p>
 */
@Service
public class CommunityEventIcsService {

    private static final int MAX_EVENTS = 500;
    private static final int FUTURE_MONTHS = 12;
    private static final DateTimeFormatter UTC_DATE_TIME = DateTimeFormatter
            .ofPattern("yyyyMMdd'T'HHmmss'Z'", Locale.ROOT)
            .withZone(ZoneOffset.UTC);

    private final CommunityEventRepository eventRepository;
    private final String publicBaseUrl;
    private final ServerMessages messages;

    public CommunityEventIcsService(CommunityEventRepository eventRepository,
            @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl,
            ServerMessages messages) {
        this.eventRepository = eventRepository;
        this.publicBaseUrl = trimTrailingSlash(publicBaseUrl);
        this.messages = messages;
    }

    /** Builds the bounded feed for the current instant. */
    @Transactional(readOnly = true)
    public String render() {
        Instant now = Instant.now();
        Instant until = now.atZone(ZoneOffset.UTC).plusMonths(FUTURE_MONTHS).toInstant();
        List<CommunityEvent> events = eventRepository.findForCalendar(now.minus(1, ChronoUnit.DAYS),
                until, PageRequest.of(0, MAX_EVENTS));
        return render(events, now);
    }

    /**
     * Renders a supplied snapshot. Package visibility keeps the deterministic
     * formatter testable without a clock or a database while the HTTP endpoint
     * always uses the repository-bounded method above.
     */
    String render(List<CommunityEvent> events, Instant generatedAt) {
        StringBuilder ical = new StringBuilder(4096);
        appendLine(ical, "BEGIN:VCALENDAR");
        appendLine(ical, "VERSION:2.0");
        appendLine(ical, "PRODID:-//Serenity Forum//Community Calendar//ES");
        appendLine(ical, "CALSCALE:GREGORIAN");
        appendLine(ical, "METHOD:PUBLISH");
        appendProperty(ical, "X-WR-CALNAME", messages.translate("Calendario de la comunidad — Serenity"));
        appendProperty(ical, "X-WR-TIMEZONE", "UTC");
        for (CommunityEvent event : events) {
            renderEvent(ical, event, generatedAt);
        }
        appendLine(ical, "END:VCALENDAR");
        return ical.toString();
    }

    private void renderEvent(StringBuilder ical, CommunityEvent event, Instant generatedAt) {
        appendLine(ical, "BEGIN:VEVENT");
        appendProperty(ical, "UID", event.getPublicKey() + "@serenity-forum");
        appendProperty(ical, "DTSTAMP", UTC_DATE_TIME.format(generatedAt));
        appendProperty(ical, "DTSTART", UTC_DATE_TIME.format(event.getStartsAt()));
        if (event.getEndsAt() != null) {
            appendProperty(ical, "DTEND", UTC_DATE_TIME.format(event.getEndsAt()));
        }
        appendProperty(ical, "SUMMARY", event.getTitle());
        appendProperty(ical, "DESCRIPTION", descriptionOf(event));
        if (event.getLocation() != null) {
            appendProperty(ical, "LOCATION", event.getLocation());
        }
        appendProperty(ical, "URL", publicBaseUrl + "/calendario");
        appendProperty(ical, "STATUS", event.isCancelled() ? "CANCELLED" : "CONFIRMED");
        appendLine(ical, "END:VEVENT");
    }

    private String descriptionOf(CommunityEvent event) {
        if (event.getMeetingUrl() == null || event.getMeetingUrl().isBlank()) {
            return event.getDescription();
        }
        return event.getDescription() + "\n" + messages.translate("Enlace de reunión: {0}", event.getMeetingUrl());
    }

    /**
     * Adds an RFC 5545 text property. Folding at UTF-8 byte boundaries keeps
     * long descriptions valid even when they contain Spanish accents or emoji.
     */
    private void appendProperty(StringBuilder output, String name, String value) {
        String escaped = escape(value);
        String line = name + ":" + escaped;
        byte[] bytes = line.getBytes(StandardCharsets.UTF_8);
        int offset = 0;
        boolean first = true;
        while (offset < bytes.length) {
            int limit = Math.min(offset + (first ? 75 : 74), bytes.length);
            while (limit > offset && limit < bytes.length
                    && (bytes[limit] & 0xC0) == 0x80) {
                limit--;
            }
            if (limit == offset) {
                limit = Math.min(offset + (first ? 75 : 74), bytes.length);
            }
            if (!first) {
                output.append(' ');
            }
            output.append(new String(bytes, offset, limit - offset, StandardCharsets.UTF_8)).append("\r\n");
            offset = limit;
            first = false;
        }
        if (bytes.length == 0) {
            appendLine(output, name + ":");
        }
    }

    private static void appendLine(StringBuilder output, String line) {
        output.append(line).append("\r\n");
    }

    private static String escape(String value) {
        return value == null ? "" : value.replace("\\", "\\\\")
                .replace(";", "\\;")
                .replace(",", "\\,")
                .replace("\r", "")
                .replace("\n", "\\n");
    }

    private static String trimTrailingSlash(String value) {
        if (value == null || value.isBlank()) {
            return "http://localhost:4200";
        }
        return value.replaceFirst("/+$", "");
    }
}
