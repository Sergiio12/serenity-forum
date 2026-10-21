package com.serenity.forum.auth;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.PersonalDataEraser;
import com.serenity.forum.user.UserRepository;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Removes sign-ups that never confirmed their address (ADR 0035). A pending
 * account has not written a word nor been seen by anybody: it is a form that
 * was never finished, not a member record, so —unlike the tombstones of ADR
 * 0006— nothing of it is kept. The username and the invitation it spent are
 * given back.
 */
@Component
public class EmailVerificationMaintenance {

    /** How long a link may stay unopened before the sign-up is forgotten. */
    static final Duration GRACE = Duration.ofDays(7);
    private static final Logger log = LoggerFactory.getLogger(EmailVerificationMaintenance.class);

    private final UserRepository users;
    private final PersonalDataEraser eraser;
    private final AuditService audit;
    private final TransactionTemplate transactions;

    @PersistenceContext
    private EntityManager entityManager;

    public EmailVerificationMaintenance(UserRepository users, PersonalDataEraser eraser, AuditService audit,
                                        PlatformTransactionManager transactionManager) {
        this.users = users;
        this.eraser = eraser;
        this.audit = audit;
        this.transactions = new TransactionTemplate(transactionManager);
        this.transactions.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Every six hours; the first pass runs ten minutes after start-up. */
    @Scheduled(fixedDelay = 6 * 3_600_000L, initialDelay = 600_000L)
    public void purgeScheduled() {
        try {
            int removed = purgeStale(Instant.now().minus(GRACE));
            if (removed > 0) {
                log.info("Altas sin confirmar eliminadas: {}", removed);
            }
        } catch (RuntimeException e) {
            log.warn("No se pudo limpiar las altas sin confirmar", e);
        }
    }

    /**
     * Deletes every pending sign-up created before the cut-off; returns how many
     * went. Each account travels in its own transaction (S-33): a row that
     * still points at one of them —nothing should, since a pending account is
     * invisible to the forum, but a stray reference must not freeze the whole
     * sweep— is logged and skipped, and the rest are released as usual.
     */
    public int purgeStale(Instant cutoff) {
        List<ForumUser> stale = users.findByEmailVerifiedAtIsNullAndCreatedAtBefore(cutoff);
        int removed = 0;
        for (ForumUser user : stale) {
            try {
                transactions.executeWithoutResult(status -> purgeOne(user));
                removed++;
            } catch (RuntimeException e) {
                log.warn("No se pudo eliminar el alta sin confirmar {}: {}", user.getUsername(), e.toString());
            }
        }
        return removed;
    }

    private void purgeOne(ForumUser user) {
        eraser.eraseAllOf(user.getId(), user.getUsername());
        entityManager.createNativeQuery("update invite_codes set used_by = null, used_at = null where used_by = ?1")
                .setParameter(1, user.getUsername()).executeUpdate();
        entityManager.createNativeQuery("delete from users_aud where id = ?1")
                .setParameter(1, user.getId()).executeUpdate();
        entityManager.createNativeQuery("delete from users where id = ?1")
                .setParameter(1, user.getId()).executeUpdate();
        audit.record(user.getUsername(), "register_expired",
                "Alta eliminada: el correo no se confirmó en " + GRACE.toDays() + " días");
        entityManager.clear();
    }
}
