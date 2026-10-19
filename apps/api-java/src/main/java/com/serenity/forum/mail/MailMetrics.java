package com.serenity.forum.mail;

import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicLong;

/**
 * Lifetime counters of the outbound mail for {@code GET /api/metrics}:
 * messages the relay accepted and messages it refused or never got. A
 * climbing failure count is the first sign of a relay that changed its
 * password or its policy; the forum itself keeps working, which is exactly
 * why nobody would notice otherwise.
 */
@Component
public class MailMetrics {

    private final AtomicLong sent = new AtomicLong();
    private final AtomicLong failures = new AtomicLong();

    public void recordSent() {
        sent.incrementAndGet();
    }

    public void recordFailure() {
        failures.incrementAndGet();
    }

    public long sent() {
        return sent.get();
    }

    public long failures() {
        return failures.get();
    }
}
