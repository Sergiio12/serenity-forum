package com.serenity.forum.notification;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;

import org.springframework.stereotype.Component;

/**
 * Single-use handshake tickets for the live notification stream. A browser
 * cannot attach the Authorization header to an EventSource, so the session
 * token used to ride the query string — leaking into access logs, browser
 * history and referrers. The client now exchanges its bearer token for a
 * random, short lived ticket that is burned on its very first use, and the
 * stream URL only ever carries that throwaway reference.
 *
 * <p>The store lives in memory: the stream itself is equally volatile — an
 * emitter dies with the node either way.</p>
 */
@Component
public class StreamTickets {

    private static final Duration DEFAULT_TTL = Duration.ofSeconds(60);
    private static final int TICKET_BYTES = 32;
    private static final int EVICT_ABOVE = 10_000;
    /** Outstanding tickets one account may hold; the oldest goes when another is issued. */
    static final int MAX_PENDING_PER_MEMBER = 8;

    private final SecureRandom random = new SecureRandom();
    private final ConcurrentMap<String, PendingTicket> tickets = new ConcurrentHashMap<>();
    private final Clock clock;
    private final Duration ttl;

    public StreamTickets() {
        this(Clock.systemUTC(), DEFAULT_TTL);
    }

    /** Full constructor, package-private so tests own the clock and the TTL. */
    StreamTickets(Clock clock, Duration ttl) {
        this.clock = clock;
        this.ttl = ttl;
    }

    /** Issues a fresh ticket for the member opening the live channel. */
    public String issue(String username) {
        byte[] payload = new byte[TICKET_BYTES];
        random.nextBytes(payload);
        String ticket = HexFormat.of().formatHex(payload);
        tickets.put(ticket, new PendingTicket(username, clock.instant().plus(ttl)));
        capPerMember(username);
        sweepStale();
        return ticket;
    }

    /**
     * Answers with the ticket owner, burning the ticket on the way out. The
     * removal happens before the validity check: a stale or replayed ticket
     * never leaves residue nor gets a second look.
     */
    public Optional<String> exchange(String ticket) {
        if (ticket == null || ticket.isBlank()) {
            return Optional.empty();
        }
        PendingTicket pending = tickets.remove(ticket);
        if (pending == null || !clock.instant().isBefore(pending.expiresAt())) {
            return Optional.empty();
        }
        return Optional.of(pending.username());
    }

    /**
     * One account cannot fill the store by asking for tickets in a loop
     * (S-37): beyond the ceiling its oldest pending tickets are dropped,
     * which is the same fate they would meet in sixty seconds.
     */
    private void capPerMember(String username) {
        List<Map.Entry<String, PendingTicket>> mine = tickets.entrySet().stream()
                .filter(entry -> entry.getValue().username().equals(username))
                .sorted(Comparator.comparing(entry -> entry.getValue().expiresAt()))
                .toList();
        for (int i = 0; i < mine.size() - MAX_PENDING_PER_MEMBER; i++) {
            tickets.remove(mine.get(i).getKey());
        }
    }

    /** Drops the expired tickets so the map stays bounded under fire. */
    private void sweepStale() {
        if (tickets.size() <= EVICT_ABOVE) {
            return;
        }
        Instant now = clock.instant();
        tickets.values().removeIf(pending -> !now.isBefore(pending.expiresAt()));
    }

    /** What a ticket remembers: who asked for it and until when it lives. */
    private record PendingTicket(String username, Instant expiresAt) {
    }
}
