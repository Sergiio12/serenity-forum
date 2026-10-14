package com.serenity.forum.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.i18n.ServerMessages;
import org.junit.jupiter.api.Test;

/** Unit tests for the bounded iCalendar renderer. */
class CommunityEventIcsServiceTest {

    @Test
    void escapesTextAndKeepsEveryPhysicalLineWithinTheRfcLimit() {
        CommunityEvent event = mock(CommunityEvent.class);
        when(event.getPublicKey()).thenReturn("event-123");
        when(event.getStartsAt()).thenReturn(Instant.parse("2030-05-14T18:00:00Z"));
        when(event.getEndsAt()).thenReturn(Instant.parse("2030-05-14T19:30:00Z"));
        when(event.getTitle()).thenReturn("Calma, sí; con \\ cuidado");
        when(event.getDescription()).thenReturn("Primera línea\n" + "á".repeat(100));
        when(event.getLocation()).thenReturn("Sala, norte");
        when(event.getMeetingUrl()).thenReturn("https://meet.example.org/serenity");
        when(event.isCancelled()).thenReturn(false);

        CommunityEventIcsService service = new CommunityEventIcsService(mock(CommunityEventRepository.class),
                "https://foro.example.org/", new ServerMessages(new ObjectMapper()));
        String feed = service.render(List.of(event), Instant.parse("2030-05-01T00:00:00Z"));

        assertThat(feed).contains("SUMMARY:Calma\\, sí\\; con \\\\ cuidado")
                .contains("DESCRIPTION:Primera línea\\ná")
                .contains("LOCATION:Sala\\, norte")
                .contains("URL:https://foro.example.org/calendario")
                .contains("DTSTAMP:20300501T000000Z")
                .contains("STATUS:CONFIRMED");
        for (String line : feed.split("\\r\\n")) {
            assertThat(line.getBytes(StandardCharsets.UTF_8)).hasSizeLessThanOrEqualTo(75);
        }
    }

    @Test
    void preservesCancelledEntriesForCalendarClients() {
        CommunityEvent event = mock(CommunityEvent.class);
        when(event.getPublicKey()).thenReturn("cancelled-event");
        when(event.getStartsAt()).thenReturn(Instant.parse("2030-05-14T18:00:00Z"));
        when(event.getDescription()).thenReturn("Se avisará de una nueva fecha.");
        when(event.getTitle()).thenReturn("Encuentro aplazado");
        when(event.isCancelled()).thenReturn(true);

        CommunityEventIcsService service = new CommunityEventIcsService(mock(CommunityEventRepository.class),
                "https://foro.example.org", new ServerMessages(new ObjectMapper()));
        assertThat(service.render(List.of(event), Instant.parse("2030-05-01T00:00:00Z")))
                .contains("STATUS:CANCELLED");
    }
}
