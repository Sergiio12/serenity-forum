package com.serenity.forum.notification;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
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
    void oneMemberCannotFillTheStoreWithPendingTickets() {
        // Same instant for every ticket: the cap, not the clock, decides.
        MovableClock clock = new MovableClock(START);
        StreamTickets tickets = new StreamTickets(clock, TTL);
        String first = tickets.issue("nube");
        for (int i = 0; i < StreamTickets.MAX_PENDING_PER_MEMBER; i++) {
            clock.advance(Duration.ofMillis(1));
            tickets.issue("nube");
        }
        String other = tickets.issue("otra");

        assertThat(tickets.exchange(first)).as("el más antiguo cayó al pasar el techo").isEmpty();
        assertThat(tickets.exchange(other)).as("el techo es por cuenta").contains("otra");
    }

    @Test
    void expiredTicketOpensNothing() {
        // Emitir y canjear no ocurre en el mismo instante: el reloj del test
        // avanza entre las dos llamadas, y con él la vida útil del ticket.
        MovableClock clock = new MovableClock(START);
        StreamTickets tickets = new StreamTickets(clock, TTL);
        String ticket = tickets.issue("nube");

        clock.advance(TTL);
        assertThat(tickets.exchange(ticket)).isEmpty();
    }

    /**
     * A clock the test moves by hand: a fixed one cannot tell a fresh ticket
     * from one that outlived its window, because nothing ever passes.
     */
    private static final class MovableClock extends Clock {

        private final ZoneId zone;

        private Instant now;

        private MovableClock(Instant now) {
            this(ZoneOffset.UTC, now);
        }

        private MovableClock(ZoneId zone, Instant now) {
            this.zone = zone;
            this.now = now;
        }

        private void advance(Duration duration) {
            this.now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return zone;
        }

        @Override
        public Clock withZone(ZoneId otherZone) {
            return new MovableClock(otherZone, now);
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
