package com.serenity.forum.security;

import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;

/**
 * Minimal in-memory sliding-window rate limiter, written in-house so the
 * forum needs no third-party throttling library. Each key keeps the exact
 * timestamps of its recent hits; an attempt is allowed while the window
 * holds fewer than the configured maximum.
 *
 * <p>State lives in the JVM: restarting the application clears the windows,
 * which is the right trade-off for a single-node community forum. What does not
 * live in the JVM is the decision of how much state is kept: the keys of the
 * authentication limits carry whatever the caller typed —the identifier of a
 * login attempt, the address of a probe—, so they can be minted without limit
 * and without ever signing in. Every window therefore ages out on its own and
 * the whole map has a ceiling, which turns a slow memory exhaustion into a
 * bounded cost.</p>
 */
@Component
public class RateLimiter {

    /** Every how many operations the stale windows are swept. */
    private static final int SWEEP_EVERY = 512;

    /**
     * Ceiling of distinct keys kept in memory. A community forum of thousands of
     * members needs a few hundred; the rest of the room is for a flood of
     * invented identifiers. Past the ceiling the keys idle for the longest go
     * first: the limiter forgets them and they are simply counted from scratch
     * on their next hit, which is the failure mode that hurts an attack most and
     * a member least.
     */
    static final int MAX_KEYS = 20_000;

    /**
     * Scopes the rejection counters may grow to. Keys are {@code scope|subject}
     * and the scopes are literals in the guards, so the ceiling is never near;
     * it only keeps a stray key shape from turning the counters into a leak.
     */
    static final int MAX_SCOPES = 32;
    static final String OTHER_SCOPE = "other";

    private final Map<String, Window> hits = new ConcurrentHashMap<>();
    private final Map<String, AtomicLong> rejections = new ConcurrentHashMap<>();
    private final AtomicInteger operations = new AtomicInteger();
    private final LongSupplier clock;

    public RateLimiter() {
        this(System::currentTimeMillis);
    }

    /** Package-private so the tests own the clock instead of waiting for it. */
    RateLimiter(LongSupplier clock) {
        this.clock = clock;
    }

    /**
     * Records one hit for the key and reports whether it is inside the limit.
     */
    public boolean tryAcquire(String key, int limit, Duration window) {
        long now = clock.getAsLong();
        long millis = window.toMillis();
        boolean[] allowed = new boolean[1];
        // compute() holds the bucket of this key, so the window of one key is
        // never touched by two threads at once.
        hits.compute(key, (ignored, current) -> {
            Window entry = current == null ? new Window(now) : current;
            entry.millis = millis;
            entry.prune(now, millis);
            if (entry.size() < limit) {
                entry.hit(now);
                allowed[0] = true;
            }
            return entry;
        });
        sweepOccasionally(now);
        if (!allowed[0]) {
            countRejection(key);
        }
        return allowed[0];
    }

    /**
     * How long until the window of a key frees one slot: the age the oldest
     * hit still counted has left. Meant for the {@code Retry-After} of a 429
     * right after a rejected {@link #tryAcquire}; never less than one second,
     * so a client that honours it does not retry inside the same window. A key
     * that is not tracked (aged out, or never hit) can retry at once.
     */
    public Duration retryAfter(String key) {
        Window entry = hits.get(key);
        if (entry == null) {
            return Duration.ZERO;
        }
        long now = clock.getAsLong();
        long[] wait = new long[1];
        hits.computeIfPresent(key, (ignored, current) -> {
            Long oldest = current.oldest();
            wait[0] = oldest == null ? 0 : oldest + current.millis - now;
            return current;
        });
        if (wait[0] <= 0) {
            return Duration.ZERO;
        }
        return Duration.ofSeconds(Math.max(1, (wait[0] + 999) / 1000));
    }

    /**
     * Rejections since start-up per scope —the part of the key before the first
     * {@code |}: {@code login}, {@code post}, {@code report}…—, sorted by scope.
     * Operators read it from {@code GET /api/metrics}: a burst in one scope is
     * either an attack or a limit that is too tight for real people.
     */
    public Map<String, Long> rejections() {
        Map<String, Long> snapshot = new TreeMap<>();
        rejections.forEach((scope, count) -> snapshot.put(scope, count.get()));
        return snapshot;
    }

    private void countRejection(String key) {
        int separator = key.indexOf('|');
        String scope = separator > 0 ? key.substring(0, separator) : key;
        if (!rejections.containsKey(scope) && rejections.size() >= MAX_SCOPES) {
            scope = OTHER_SCOPE;
        }
        rejections.computeIfAbsent(scope, ignored -> new AtomicLong()).incrementAndGet();
    }

    /** How many keys are being tracked; the tests watch the memory through it. */
    int trackedKeys() {
        return hits.size();
    }

    /** Whether a key is still tracked, or already aged out of the map. */
    boolean tracks(String key) {
        return hits.containsKey(key);
    }

    /**
     * Ages out every window and keeps the map under its ceiling. Runs from the
     * same per-key lock as the writes, so no window is swept while it is being
     * used.
     */
    private void sweepOccasionally(long now) {
        if (operations.incrementAndGet() % SWEEP_EVERY != 0) {
            return;
        }
        for (String key : new ArrayList<>(hits.keySet())) {
            hits.computeIfPresent(key, (ignored, entry) -> {
                entry.prune(now, entry.millis);
                return entry.isEmpty() ? null : entry;
            });
        }
        enforceCeiling();
    }

    /** Drops the keys idle for the longest while the map is over its ceiling. */
    private void enforceCeiling() {
        int excess = hits.size() - MAX_KEYS;
        if (excess <= 0) {
            return;
        }
        List<Map.Entry<String, Window>> idlest = new ArrayList<>(hits.entrySet());
        idlest.sort(Comparator.comparingLong(entry -> entry.getValue().lastHit));
        for (Map.Entry<String, Window> entry : idlest.subList(0, excess)) {
            hits.remove(entry.getKey(), entry.getValue());
        }
    }

    /** The recent hits of one key and the window they are counted in. */
    private static final class Window {

        private final Deque<Long> stamps = new ArrayDeque<>();

        /** Written under the map lock, read by the ceiling check. */
        private volatile long millis;
        private volatile long lastHit;

        Window(long now) {
            this.lastHit = now;
        }

        /** Drops the hits that fell out of the window. */
        void prune(long now, long windowMillis) {
            long oldestAllowed = now - windowMillis;
            while (!stamps.isEmpty() && stamps.peekFirst() <= oldestAllowed) {
                stamps.pollFirst();
            }
        }

        void hit(long now) {
            stamps.addLast(now);
            lastHit = now;
        }

        /** The oldest hit still counted, or null when the window is empty. */
        Long oldest() {
            return stamps.peekFirst();
        }

        int size() {
            return stamps.size();
        }

        boolean isEmpty() {
            return stamps.isEmpty();
        }
    }
}
