package com.serenity.forum.support;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import com.serenity.forum.observability.TechSignal;
import com.serenity.forum.observability.TechSignalSender;

/**
 * Test double for the transport to the audit service.
 *
 * <p>It records what the application tried to send and always accepts. That is
 * the point: integration tests care about <em>which</em> incidents the
 * application decides to report, and standing up a real audit service to answer
 * that question would test the wrong half of the boundary.
 *
 * <p>Thread-safe because the emitter delivers from its own worker thread while
 * the test thread reads.
 */
public class TechSignalRecorder implements TechSignalSender {

    private final List<TechSignal> received = new CopyOnWriteArrayList<>();

    @Override
    public boolean send(List<TechSignal> batch) {
        received.addAll(batch);
        return true;
    }

    /** Every signal recorded so far. */
    public List<TechSignal> all() {
        return List.copyOf(received);
    }

    /** Drops everything recorded, for tests that assert on a clean slate. */
    public void clear() {
        received.clear();
    }

    /** How many signals match both the level and the source. */
    public long count(String level, String source) {
        return received.stream()
                .filter(signal -> signal.normalizedLevel().equals(level))
                .filter(signal -> source == null || source.equals(signal.source()))
                .count();
    }

    /**
     * Waits until at least {@code expected} signals matching the level and source
     * have been delivered.
     *
     * <p>Emission is asynchronous by design, so a test that asserts immediately
     * after the request returns is racing the worker thread. Waiting on the
     * condition rather than sleeping a fixed amount keeps the suite fast and
     * stops it failing on a slow machine for no reason.
     */
    public void awaitCount(String level, String source, long expected) throws InterruptedException {
        long deadline = System.currentTimeMillis() + 10_000;
        while (count(level, source) < expected) {
            if (System.currentTimeMillis() > deadline) {
                throw new AssertionError("se esperaban " + expected + " señales " + level + "/" + source
                        + " y hay " + count(level, source) + ": " + received);
            }
            Thread.sleep(10);
        }
    }
}
