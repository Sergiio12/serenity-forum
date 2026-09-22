package com.serenity.forum.thread;

import com.serenity.forum.security.RateLimiter;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Decides which requests of a thread count as a view. The counter used to
 * grow on every {@code GET}: every page of the same reading, every refresh
 * and every poll of the "new replies" banner (one request per minute per
 * open tab) inflated it, so the "views" sort and the figure under the title
 * measured traffic rather than readers.
 *
 * <p>A view is now one visitor per thread per {@link #WINDOW}: the account
 * when signed in, the client address otherwise. The memory lives in the JVM
 * (its own sliding-window limiter, apart from the authentication one so a
 * burst of reads can never evict a login window) and forgets on restart,
 * which at worst counts a reader twice.</p>
 */
@Component
public class ThreadViewCounter {

    /** How long one visitor keeps counting as the same reading of a thread. */
    static final Duration WINDOW = Duration.ofMinutes(30);

    private final RateLimiter recentReaders = new RateLimiter();

    /**
     * Whether this is the first request of the visitor for the thread inside
     * the window; the call itself records the visit.
     */
    public boolean firstVisit(long threadId, String visitorKey) {
        return recentReaders.tryAcquire(threadId + "|" + visitorKey, 1, WINDOW);
    }
}
