package com.serenity.forum.safety;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationLogRepository;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

/** Real transactions on the test database; no running preview is touched. */
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:safety_concurrency;"
        + "DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000")
class SafetySignalConcurrencyTest extends BaseIntegrationTest {

    @MockitoSpyBean
    private SafetySignalRepository signals;

    @Autowired
    private SafetySignalService service;

    @MockitoSpyBean
    private UserRepository users;

    @Autowired
    private ModerationLogRepository moderationLog;

    @Autowired
    private PlatformTransactionManager transactions;

    @Test
    void twoReviewersCannotBothCloseTheSameSignal() throws Exception {
        String key = freshSignal();

        CountDownLatch firstApplied = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);

        AtomicInteger number = new AtomicInteger();
        ExecutorService pool = Executors.newFixedThreadPool(2, runnable -> {
            Thread thread = new Thread(runnable, "safety-review-" + number.incrementAndGet());
            thread.setDaemon(true);
            return thread;
        });
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                service.review(key, "EquipoSerenidad",
                        new SafetyReviewRequest(SafetyOutcome.SUPPORT_OFFERED, "Primera"));
                signals.flush();
                firstApplied.countDown();
                await(releaseFirst);
            }));
            if (!firstApplied.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS); // surface the first worker's failure, if any
                throw new AssertionError("first transaction did not reach the hold");
            }
            clearInvocations(signals);
            clearInvocations(users);
            Future<SafetySignalDto> second = pool.submit(() -> service.review(key, "admin",
                    new SafetyReviewRequest(SafetyOutcome.NO_ACTION, "Segunda")));
            // The spy records entry before the SQL returns, including a blocked SELECT FOR UPDATE.
            verify(signals, timeout(10_000)).findByPublicKeyForReview(key);
            boolean passedStatusCheck;
            try {
                verify(users, timeout(800)).findByUsername("admin");
                passedStatusCheck = true;
            } catch (AssertionError stillWaiting) {
                passedStatusCheck = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(passedStatusCheck).as("the second lookup waits for the first transaction").isFalse();
            assertThatThrownBy(() -> second.get(10, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class).hasCauseInstanceOf(BadRequestException.class);
            SafetySignal saved = signals.findByPublicKey(key).orElseThrow();
            assertThat(saved.getOutcome()).isEqualTo(SafetyOutcome.SUPPORT_OFFERED);
            assertThat(saved.getReviewNote()).isEqualTo("Primera");
            long records = moderationLog.findAll().stream()
                    .filter(entry -> entry.getAction() == ModAction.SAFETY_REVIEWED
                            && entry.getTargetLabel().equals("Señal " + key)).count();
            assertThat(records).as("one moderation record").isEqualTo(1);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void aWaitingReviewCanProceedAfterTheFirstTransactionRollsBack() throws Exception {
        String key = freshSignal();
        CountDownLatch firstLocked = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                SafetySignal signal = signals.findByPublicKeyForReview(key).orElseThrow();
                signal.setStatus(SafetySignalStatus.REVIEWED);
                signal.setOutcome(SafetyOutcome.ESCALATED);
                signals.flush();
                firstLocked.countDown();
                await(releaseFirst);
                status.setRollbackOnly();
            }));
            if (!firstLocked.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("first transaction did not acquire the lock");
            }
            clearInvocations(signals);
            clearInvocations(users);
            Future<SafetySignalDto> second = pool.submit(() -> service.review(key, "admin",
                    new SafetyReviewRequest(SafetyOutcome.NO_ACTION, "Después")));
            verify(signals, timeout(10_000)).findByPublicKeyForReview(key);
            boolean passedStatusCheck;
            try {
                verify(users, timeout(800)).findByUsername("admin");
                passedStatusCheck = true;
            } catch (AssertionError stillWaiting) {
                passedStatusCheck = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(passedStatusCheck).as("the contender waits for the rollback").isFalse();
            assertThat(second.get(10, TimeUnit.SECONDS).outcome()).isEqualTo(SafetyOutcome.NO_ACTION);
            assertThat(signals.findByPublicKey(key).orElseThrow().getReviewNote()).isEqualTo("Después");
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void lockingOneSignalDoesNotBlockReviewingAnother() throws Exception {
        String heldKey = freshSignal();
        String otherKey = freshSignal();
        CountDownLatch firstLocked = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                signals.findByPublicKeyForReview(heldKey).orElseThrow();
                firstLocked.countDown();
                await(releaseFirst);
            }));
            if (!firstLocked.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("first transaction did not acquire the lock");
            }
            Future<SafetySignalDto> second = pool.submit(() -> service.review(otherKey, "admin",
                    new SafetyReviewRequest(SafetyOutcome.NO_ACTION, null)));
            assertThat(second.get(10, TimeUnit.SECONDS).status()).isEqualTo(SafetySignalStatus.REVIEWED);
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(signals.findByPublicKey(heldKey).orElseThrow().getStatus()).isEqualTo(SafetySignalStatus.OPEN);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    private String freshSignal() {
        SafetySignal fresh = new SafetySignal();
        fresh.setUser(users.findByUsername("nube_tinta").orElseThrow());
        fresh.setSource(SafetySignalSource.MEMBER_REPORT);
        fresh.setSeverity(SafetySeverity.MEDIUM);
        fresh.setContentType(SafetyContentType.POST);
        return signals.saveAndFlush(fresh).getPublicKey();
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new IllegalStateException("Timed out waiting for the test to release the review");
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }
}
