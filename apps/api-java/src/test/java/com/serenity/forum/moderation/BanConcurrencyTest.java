package com.serenity.forum.moderation;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.notification.Notification;
import com.serenity.forum.notification.NotificationRepository;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

/** Real concurrent transactions against an isolated H2 database, never the preview. */
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:ban_concurrency;"
        + "DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000")
class BanConcurrencyTest extends BaseIntegrationTest {

    @MockitoSpyBean
    private BanRepository bans;

    @Autowired
    private BanService service;

    @Autowired
    private AppealService appealService;

    @MockitoSpyBean
    private AppealRepository appeals;

    @MockitoSpyBean
    private UserRepository users;

    @Autowired
    private NotificationRepository notifications;

    @Autowired
    private PlatformTransactionManager transactions;

    @Test
    void twoModeratorsCannotCreateTwoConcurrentActiveSanctions() throws Exception {
        String username = registerNamed("sanconcurrente");
        Long userId = users.findByUsername(username).orElseThrow().getId();
        CountDownLatch firstSaved = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        CountDownLatch secondStarted = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                service.ban(username, "admin", "Primera decisión", null);
                bans.flush();
                firstSaved.countDown();
                await(releaseFirst);
            }));
            if (!firstSaved.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("La primera sanción no llegó a la espera");
            }
            clearInvocations(bans);
            Future<BanDto> second = pool.submit(() -> {
                secondStarted.countDown();
                return service.ban(username, "admin", "Segunda decisión", null);
            });
            assertThat(secondStarted.await(10, TimeUnit.SECONDS)).isTrue();
            boolean passedActiveCheck;
            try {
                verify(bans, timeout(1_000)).findFirstByUserIdAndLiftedAtIsNullOrderByCreatedAtDescIdDesc(userId);
                passedActiveCheck = true;
            } catch (AssertionError waitingForMember) {
                passedActiveCheck = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(passedActiveCheck).as("el segundo espera antes de consultar el estado").isFalse();
            assertThatThrownBy(() -> second.get(10, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class).hasCauseInstanceOf(ConflictException.class);
            ForumUser saved = users.findByUsername(username).orElseThrow();
            assertThat(saved.isBanned()).isTrue();
            assertThat(saved.getBanReason()).isEqualTo("Primera decisión");
            assertThat(bans.findByUserIdOrderByCreatedAtDesc(userId)).hasSize(1);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void twoModeratorsCannotLiftTheSameSanctionTwice() throws Exception {
        String username = registerNamed("doblelevantar");
        long banId = service.ban(username, "admin", "Sanción a revisar", null).id();
        CountDownLatch firstSaved = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        CountDownLatch secondStarted = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                service.lift(banId, "admin", "Primera revisión");
                bans.flush();
                firstSaved.countDown();
                await(releaseFirst);
            }));
            if (!firstSaved.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("El primer levantamiento no llegó a la espera");
            }
            clearInvocations(bans);
            Future<BanDto> second = pool.submit(() -> {
                secondStarted.countDown();
                return service.lift(banId, "admin", "Segunda revisión");
            });
            assertThat(secondStarted.await(10, TimeUnit.SECONDS)).isTrue();
            boolean readBeforeFirstCommit;
            try {
                verify(bans, timeout(1_000)).findById(banId);
                readBeforeFirstCommit = true;
            } catch (AssertionError waitingForMember) {
                readBeforeFirstCommit = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(readBeforeFirstCommit).as("la segunda revisión espera antes de leer la sanción").isFalse();
            assertThatThrownBy(() -> second.get(10, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class).hasCauseInstanceOf(BadRequestException.class);
            assertThat(bans.findById(banId).orElseThrow().getLiftNote()).isEqualTo("Primera revisión");
            assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent().stream()
                    .map(Notification::getType).filter(type -> type == NotificationType.SANCTION_LIFTED).count())
                    .isEqualTo(1);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void concurrentSanctionScreensRecordOneExpiry() throws Exception {
        String username = registerNamed("caducidadparalela");
        ForumUser member = users.findByUsername(username).orElseThrow();
        Ban expired = new Ban();
        expired.setUser(member);
        expired.setIssuedBy(users.findByUsername("admin").orElseThrow());
        expired.setReason("Temporal ya cumplida");
        expired.setExpiresAt(Instant.now().minusSeconds(60));
        bans.saveAndFlush(expired);
        member.setBanned(true);
        member.setBanReason("Temporal ya cumplida");
        users.saveAndFlush(member);
        CountDownLatch firstSaved = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        CountDownLatch secondStarted = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                assertThat(service.sanctionViewFor(username).banned()).isFalse();
                bans.flush();
                firstSaved.countDown();
                await(releaseFirst);
            }));
            if (!firstSaved.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("La primera caducidad no llegó a la espera");
            }
            clearInvocations(bans);
            Future<SanctionViewDto> second = pool.submit(() -> {
                secondStarted.countDown();
                return service.sanctionViewFor(username);
            });
            assertThat(secondStarted.await(10, TimeUnit.SECONDS)).isTrue();
            boolean readBeforeFirstCommit;
            try {
                verify(bans, timeout(1_000))
                        .findFirstByUserIdAndLiftedAtIsNullOrderByCreatedAtDescIdDesc(member.getId());
                readBeforeFirstCommit = true;
            } catch (AssertionError waitingForMember) {
                readBeforeFirstCommit = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(readBeforeFirstCommit).as("la segunda pantalla espera antes de consultar la sanción").isFalse();
            assertThat(second.get(10, TimeUnit.SECONDS).banned()).isFalse();
            assertThat(users.findByUsername(username).orElseThrow().isBanned()).isFalse();
            assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent().stream()
                    .map(Notification::getType).filter(type -> type == NotificationType.SANCTION_LIFTED).count())
                    .isEqualTo(1);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void expirySweepRechecksAfterANewerSanctionCommits() throws Exception {
        String username = registerNamed("barridoparalelo");
        ForumUser member = users.findByUsername(username).orElseThrow();
        Ban expired = new Ban();
        expired.setUser(member);
        expired.setIssuedBy(users.findByUsername("admin").orElseThrow());
        expired.setReason("Sanción antigua");
        expired.setExpiresAt(Instant.now().minusSeconds(60));
        bans.saveAndFlush(expired);
        member.setBanned(true);
        member.setBanReason("Sanción antigua");
        users.saveAndFlush(member);
        CountDownLatch firstSaved = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                service.ban(username, "admin", "Sanción nueva", null);
                bans.flush();
                firstSaved.countDown();
                await(releaseFirst);
            }));
            if (!firstSaved.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("La sanción nueva no llegó a la espera");
            }
            clearInvocations(users);
            clearInvocations(bans);
            Future<?> sweep = pool.submit(service::sweepExpired);
            verify(users, timeout(10_000)).findByIdForUpdate(member.getId());
            boolean readBeforeFirstCommit;
            try {
                verify(bans, timeout(1_000)).findById(expired.getId());
                readBeforeFirstCommit = true;
            } catch (AssertionError waitingForMember) {
                readBeforeFirstCommit = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(readBeforeFirstCommit).as("el barrido vuelve a leer tras bloquear al miembro").isFalse();
            sweep.get(10, TimeUnit.SECONDS);
            ForumUser saved = users.findByUsername(username).orElseThrow();
            assertThat(saved.isBanned()).isTrue();
            assertThat(saved.getBanReason()).isEqualTo("Sanción nueva");
            assertThat(bans.findByUserIdOrderByCreatedAtDesc(member.getId()).stream()
                    .filter(ban -> ban.isActive(Instant.now())).count()).isEqualTo(1);
            assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent().stream()
                    .map(Notification::getType).filter(type -> type == NotificationType.SANCTION_LIFTED).count())
                    .isEqualTo(1);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void concurrentAppealSubmissionsCreateOnlyOneRequest() throws Exception {
        String username = registerNamed("apelenvioparalelo");
        long banId = service.ban(username, "admin", "Sanción a revisar", null).id();
        CountDownLatch firstSaved = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                appealService.create(username, "Primera solicitud de revisión.", banId);
                appeals.flush();
                firstSaved.countDown();
                await(releaseFirst);
            }));
            if (!firstSaved.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("La primera apelación no llegó a la espera");
            }
            clearInvocations(users);
            clearInvocations(appeals);
            Future<AppealDto> second = pool.submit(() -> appealService.create(username, "Segunda solicitud.", banId));
            verify(users, timeout(10_000)).findByUsernameForUpdate(username);
            boolean checkedBeforeFirstCommit;
            try {
                verify(appeals, timeout(1_000)).existsByBanId(banId);
                checkedBeforeFirstCommit = true;
            } catch (AssertionError waitingForMember) {
                checkedBeforeFirstCommit = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(checkedBeforeFirstCommit).as("el segundo envío espera al primero").isFalse();
            assertThatThrownBy(() -> second.get(10, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class).hasCauseInstanceOf(BadRequestException.class);
            assertThat(appeals.findByBanId(banId)).isPresent();
            assertThat(appeals.findAll().stream().filter(appeal -> appeal.getBan().getId() == banId).count())
                    .isEqualTo(1);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void anAppealWaitingForAReplacementDoesNotAttachToTheNewSanction() throws Exception {
        String username = registerNamed("apeldesfasada");
        long userId = users.findByUsername(username).orElseThrow().getId();
        long oldId = service.ban(username, "admin", "Primera sanción", null).id();
        CountDownLatch replacementSaved = new CountDownLatch(1);
        CountDownLatch releaseReplacement = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<Long> replacement = pool.submit(() -> new TransactionTemplate(transactions).execute(status -> {
                service.lift(oldId, "admin", "Decisión revisada");
                long newId = service.ban(username, "admin", "Sanción posterior", null).id();
                bans.flush();
                replacementSaved.countDown();
                await(releaseReplacement);
                return newId;
            }));
            if (!replacementSaved.await(10, TimeUnit.SECONDS)) {
                replacement.get(1, TimeUnit.SECONDS);
                throw new AssertionError("La sustitución no llegó a la espera");
            }
            clearInvocations(users);
            clearInvocations(bans);
            Future<AppealDto> submitted = pool.submit(() -> appealService.create(username,
                    "Solicito revisar la sanción que estaba viendo.", oldId));
            verify(users, timeout(10_000)).findByUsernameForUpdate(username);
            boolean readBeforeCommit;
            try {
                verify(bans, timeout(1_000))
                        .findFirstByUserIdAndLiftedAtIsNullOrderByCreatedAtDescIdDesc(userId);
                readBeforeCommit = true;
            } catch (AssertionError waitingForMember) {
                readBeforeCommit = false;
            }
            releaseReplacement.countDown();
            long newId = replacement.get(10, TimeUnit.SECONDS);
            assertThat(readBeforeCommit).as("el envío espera antes de comprobar la sanción").isFalse();
            assertThatThrownBy(() -> submitted.get(10, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class).hasCauseInstanceOf(ConflictException.class);
            assertThat(appeals.findByBanId(oldId)).isEmpty();
            assertThat(appeals.findByBanId(newId)).isEmpty();
            assertThat(users.findByUsername(username).orElseThrow().getBanReason()).isEqualTo("Sanción posterior");
        } finally {
            releaseReplacement.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    @Test
    void concurrentAppealDecisionsDoNotOverwriteEachOther() throws Exception {
        String username = registerNamed("apelparalela");
        long banId = service.ban(username, "admin", "Sanción a revisar", null).id();
        long appealId = appealService.create(username, "Solicito una revisión de la sanción.", banId).id();
        CountDownLatch firstSaved = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            Future<?> first = pool.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
                appealService.resolve(appealId, "admin", true, "Primera decisión");
                appeals.flush();
                firstSaved.countDown();
                await(releaseFirst);
            }));
            if (!firstSaved.await(10, TimeUnit.SECONDS)) {
                first.get(1, TimeUnit.SECONDS);
                throw new AssertionError("La primera resolución no llegó a la espera");
            }
            clearInvocations(appeals);
            clearInvocations(users);
            Future<AppealDto> second = pool.submit(() -> appealService.resolve(appealId, "admin", false, "Segunda"));
            verify(appeals, timeout(10_000)).findByIdForUpdate(appealId);
            boolean readModeratorBeforeFirstCommit;
            try {
                verify(users, timeout(1_000)).findByUsername("admin");
                readModeratorBeforeFirstCommit = true;
            } catch (AssertionError waitingForAppeal) {
                readModeratorBeforeFirstCommit = false;
            }
            releaseFirst.countDown();
            first.get(10, TimeUnit.SECONDS);
            assertThat(readModeratorBeforeFirstCommit).as("la segunda decisión espera a la primera").isFalse();
            assertThatThrownBy(() -> second.get(10, TimeUnit.SECONDS))
                    .isInstanceOf(ExecutionException.class).hasCauseInstanceOf(BadRequestException.class);
            Appeal saved = appeals.findById(appealId).orElseThrow();
            assertThat(saved.getStatus()).isEqualTo(AppealStatus.ACCEPTED);
            assertThat(saved.getResolutionNote()).isEqualTo("Primera decisión");
            assertThat(users.findByUsername(username).orElseThrow().isBanned()).isFalse();
            assertThat(notifications.pageFor(username, PageRequest.of(0, 100)).getContent().stream()
                    .map(Notification::getType).filter(type -> type == NotificationType.APPEAL_RESOLVED).count())
                    .isEqualTo(1);
        } finally {
            releaseFirst.countDown();
            pool.shutdownNow();
            pool.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new IllegalStateException("No se liberó la transacción de prueba");
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }
}
