package com.serenity.forum.security;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The limiter counts attempts and, just as importantly, decides how much of the
 * process memory an anonymous caller is allowed to occupy: the keys of the
 * authentication limits are minted by whoever calls, without ever signing in.
 */
class RateLimiterTest {

    private static final Duration WINDOW = Duration.ofMinutes(15);

    private final AtomicLong now = new AtomicLong(1_000L);
    private final RateLimiter limiter = new RateLimiter(now::get);

    @Test
    void allowsUpToTheLimitAndRefusesTheRest() {
        for (int hit = 0; hit < 5; hit++) {
            assertThat(limiter.tryAcquire("login|203.0.113.7|nube", 5, WINDOW)).isTrue();
        }

        assertThat(limiter.tryAcquire("login|203.0.113.7|nube", 5, WINDOW)).isFalse();
    }

    @Test
    void saysHowLongUntilTheWindowFreesASlot() {
        // Five hits a minute apart fill the window; the oldest is 4 minutes
        // old, so the next slot frees in 15 - 4 = 11 minutes.
        for (int hit = 0; hit < 5; hit++) {
            limiter.tryAcquire("login|203.0.113.7|nube", 5, WINDOW);
            now.addAndGet(Duration.ofMinutes(1).toMillis());
        }
        now.addAndGet(-Duration.ofMinutes(1).toMillis());
        assertThat(limiter.tryAcquire("login|203.0.113.7|nube", 5, WINDOW)).isFalse();

        assertThat(limiter.retryAfter("login|203.0.113.7|nube")).isEqualTo(Duration.ofMinutes(11));
        // Fractions round up and the floor is one second: a client that
        // honours the header never retries inside the same window.
        now.addAndGet(Duration.ofMinutes(11).toMillis() - 300);
        assertThat(limiter.retryAfter("login|203.0.113.7|nube")).isEqualTo(Duration.ofSeconds(1));
        // A key the limiter never saw —or already forgot— can retry at once.
        assertThat(limiter.retryAfter("login|203.0.113.7|desconocida")).isZero();
    }

    @Test
    void eachKeyIsCountedApart() {
        for (int hit = 0; hit < 5; hit++) {
            limiter.tryAcquire("login|203.0.113.7|nube", 5, WINDOW);
        }

        assertThat(limiter.tryAcquire("login|203.0.113.7|otra_cuenta", 5, WINDOW)).isTrue();
        assertThat(limiter.tryAcquire("login|198.51.100.4|nube", 5, WINDOW)).isTrue();
    }

    @Test
    void theWindowSlidesInsteadOfResetting() {
        for (int minute = 0; minute < 5; minute++) {
            now.addAndGet(Duration.ofMinutes(1).toMillis());
            assertThat(limiter.tryAcquire("acceso", 5, WINDOW)).isTrue();
        }
        now.addAndGet(Duration.ofMinutes(1).toMillis());
        assertThat(limiter.tryAcquire("acceso", 5, WINDOW)).isFalse();

        // Sixteen minutes after the first hit, that one falls out and the
        // window lets one attempt through again: no global reset, no waiting
        // for the whole window either.
        now.addAndGet(Duration.ofMinutes(10).toMillis());
        assertThat(limiter.tryAcquire("acceso", 5, WINDOW)).isTrue();
    }

    @Test
    void staleKeysAgeOutWithoutAnybodyAskingAboutThemAgain() {
        for (int key = 0; key < 40; key++) {
            limiter.tryAcquire("sondeo|" + key, 5, WINDOW);
        }
        assertThat(limiter.trackedKeys()).isEqualTo(40);

        now.addAndGet(WINDOW.toMillis() + 1);
        for (int extra = 0; extra < 512; extra++) {
            limiter.tryAcquire("ruido|" + extra, 5, WINDOW);
        }

        // The sweep rides on ordinary traffic: an invented key that nobody
        // retries must not stay in the map for the life of the process.
        assertThat(limiter.tracks("sondeo|0")).isFalse();
        assertThat(limiter.tracks("sondeo|39")).isFalse();
        assertThat(limiter.tracks("ruido|511")).isTrue();
    }

    @Test
    void theCeilingBoundsTheMemoryOneCallerCanOccupy() {
        for (int key = 0; key < RateLimiter.MAX_KEYS + 500; key++) {
            limiter.tryAcquire("invento|" + key, 5, WINDOW);
        }
        // One more sweep, on a key that adds nothing, so the ceiling is applied.
        for (int extra = 0; extra < 512; extra++) {
            limiter.tryAcquire("invento|0", 5, WINDOW);
        }

        assertThat(limiter.trackedKeys()).isLessThanOrEqualTo(RateLimiter.MAX_KEYS);
    }

    @Test
    void theSameKeyUnderTwoLimitsKeepsItsOwnCount() {
        assertThat(limiter.tryAcquire("mixta", 5, WINDOW)).isTrue();
        assertThat(limiter.tryAcquire("mixta", 2, Duration.ofHours(1))).isTrue();
        assertThat(limiter.tryAcquire("mixta", 2, Duration.ofHours(1))).isFalse();
    }

    @Test
    void rejectionsAreCountedPerScopeForTheOperator() {
        RateLimiter limiter = new RateLimiter(() -> 0L);
        assertThat(limiter.rejections()).isEmpty();

        limiter.tryAcquire("login|10.0.0.1|ana", 1, Duration.ofMinutes(1));
        limiter.tryAcquire("login|10.0.0.1|ana", 1, Duration.ofMinutes(1));
        limiter.tryAcquire("login|10.0.0.2|bea", 1, Duration.ofMinutes(1));
        limiter.tryAcquire("login|10.0.0.2|bea", 1, Duration.ofMinutes(1));
        limiter.tryAcquire("post|ana", 1, Duration.ofMinutes(1));
        limiter.tryAcquire("post|ana", 1, Duration.ofMinutes(1));
        limiter.tryAcquire("report|ana", 5, Duration.ofMinutes(1));

        // Only refusals count, grouped by the scope before the first separator.
        assertThat(limiter.rejections()).containsExactly(
                java.util.Map.entry("login", 2L),
                java.util.Map.entry("post", 1L));
    }

    @Test
    void aStrayKeyShapeCannotTurnTheRejectionCountersIntoALeak() {
        RateLimiter limiter = new RateLimiter(() -> 0L);
        for (int i = 0; i < RateLimiter.MAX_SCOPES + 10; i++) {
            limiter.tryAcquire("scope-" + i + "|x", 0, Duration.ofMinutes(1));
        }
        assertThat(limiter.rejections()).hasSize(RateLimiter.MAX_SCOPES + 1)
                .containsEntry(RateLimiter.OTHER_SCOPE, 10L);
    }
}
