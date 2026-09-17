package com.serenity.forum.notification;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

/**
 * The stream handshake: a ticket opens the channel exactly once, inside its
 * short life, and everything else —unknown, replayed, stale— is refused.
 */
class StreamTicketsTest {

    private static final Duration TTL = Duration.ofSeconds(60);
    private static final Instant START = Instant.parse("2026-09-17T10:00:00Z");

    private StreamTickets ticketsAt(Instant instant) {
        return new StreamTickets(Clock.fixed(instant, ZoneOffset.UTC), TTL);
    }

    @Test
    void issuedTicketOpensExactlyOnce() {
        StreamTickets tickets = ticketsAt(START);
        String ticket = tickets.issue("nube");

        assertThat(ticket).matches("[0-9a-f]{64}");
        assertThat(tickets.exchange(ticket)).contains("nube");
        assertThat(tickets.exchange(ticket)).as("la repetición ya no vale").isEmpty();
    }

    @Test
    void unknownBlankAndNullTicketsOpenNothing() {
        StreamTickets tickets = ticketsAt(START);
        tickets.issue("nube");

        assertThat(tickets.exchange("0".repeat(64))).isEmpty();
        assertThat(tickets.exchange(" ")).isEmpty();
        assertThat(tickets.exchange(null)).isEmpty();
    }

    @Test
    void expiredTicketOpensNothing() {
        StreamTickets tickets = ticketsAt(START.plus(TTL));
        String ticket = tickets.issue("nube");

        assertThat(tickets.exchange(ticket)).isEmpty();
    }
}
