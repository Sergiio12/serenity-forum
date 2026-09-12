package com.serenity.forum.security;

import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Minimal in-memory sliding-window rate limiter, written in-house so the
 * forum needs no third-party throttling library. Each key keeps the exact
 * timestamps of its recent hits; an attempt is allowed while the window
 * holds fewer than the configured maximum.
 *
 * <p>State lives in the JVM: restarting the application clears the windows,
 * which is the right trade-off for a single-node community forum.</p>
 */
@Component
public class RateLimiter {

    private static final int SWEEP_EVERY = 512;

    private final Map<String, Deque<Long>> hits = new ConcurrentHashMap<>();
    private int operations;

    /**
     * Records one hit for the key and reports whether it is inside the limit.
     */
    public boolean tryAcquire(String key, int limit, Duration window) {
        long now = System.currentTimeMillis();
        long oldestAllowed = now - window.toMillis();
        boolean[] allowed = new boolean[1];
        hits.compute(key, (ignored, deque) -> {
            Deque<Long> window1 = deque == null ? new ArrayDeque<>() : deque;
            while (!window1.isEmpty() && window1.peekFirst() <= oldestAllowed) {
                window1.pollFirst();
            }
            if (window1.size() < limit) {
                window1.addLast(now);
                allowed[0] = true;
            }
            return window1;
        });
        sweepOccasionally();
        return allowed[0];
    }

    /**
     * Drops the emptied windows so the map never grows without bound.
     */
    private void sweepOccasionally() {
        operations++;
        if (operations % SWEEP_EVERY != 0) {
            return;
        }
        Iterator<Map.Entry<String, Deque<Long>>> entries = hits.entrySet().iterator();
        while (entries.hasNext()) {
            if (entries.next().getValue().isEmpty()) {
                entries.remove();
            }
        }
    }
}
