package com.serenity.forum.notification;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

/**
 * Retention of the bell. A notification is a nudge, not a record: once read
 * it has done its job, and an unread one from a year ago will not be acted
 * upon. Without a ceiling the table grows with every reaction, reply and
 * follow for as long as the account exists, carrying usernames and thread
 * titles that nobody will look at again (S-80, data minimisation).
 *
 * <p>What goes, nightly: notifications read more than {@link #READ_RETENTION}
 * ago, dismissed more than {@link #DISMISSED_RETENTION} ago, or older than
 * {@link #UNREAD_RETENTION} whatever their state. The revision rows
 * ({@code notifications_aud}) go with them: a history of a nudge is still a
 * nudge. Native SQL for the same reason as {@code PersonalDataEraser}: the
 * entity carries a soft-delete restriction and Envers would otherwise keep
 * the trail.</p>
 *
 * <p>The same night the retired push endpoints go (S-97): a row revoked by
 * the member or displaced by a newer device still names a browser, and
 * nothing reads it again after {@link #RETIRED_DEVICE_RETENTION}.</p>
 */
@Component
public class NotificationMaintenance {

    static final Duration READ_RETENTION = Duration.ofDays(90);
    static final Duration DISMISSED_RETENTION = Duration.ofDays(30);
    static final Duration UNREAD_RETENTION = Duration.ofDays(365);
    static final Duration RETIRED_DEVICE_RETENTION = Duration.ofDays(30);

    private static final Logger LOG = LoggerFactory.getLogger(NotificationMaintenance.class);

    private static final String EXPIRED = "(read_at is not null and read_at < ?1) "
            + "or (deleted = true and deleted_at < ?2) or created_at < ?3";

    @PersistenceContext
    private EntityManager entityManager;

    /** Nightly, before the account deletions (04:45) so both share the quiet hours. */
    @Scheduled(cron = "0 20 4 * * *")
    public void prune() {
        Instant now = Instant.now();
        int pruned = pruneAt(now);
        if (pruned > 0) {
            LOG.info("notifications pruned: {}", pruned);
        }
        int devices = pruneRetiredDevicesAt(now);
        if (devices > 0) {
            LOG.info("retired push subscriptions pruned: {}", devices);
        }
    }

    /**
     * Hard-deletes the push subscriptions retired before {@code now} minus
     * {@link #RETIRED_DEVICE_RETENTION}, revision rows included; returns how
     * many went.
     */
    @Transactional
    public int pruneRetiredDevicesAt(Instant now) {
        Instant retiredBefore = now.minus(RETIRED_DEVICE_RETENTION);
        entityManager.flush();
        entityManager.createNativeQuery("delete from push_subscriptions_aud where id in "
                        + "(select id from push_subscriptions where deleted = true and deleted_at < ?1)")
                .setParameter(1, retiredBefore)
                .executeUpdate();
        return entityManager.createNativeQuery(
                        "delete from push_subscriptions where deleted = true and deleted_at < ?1")
                .setParameter(1, retiredBefore)
                .executeUpdate();
    }

    /** Same as {@link #prune()} for a given instant; returns how many live rows left. */
    @Transactional
    public int pruneAt(Instant now) {
        Instant readBefore = now.minus(READ_RETENTION);
        Instant dismissedBefore = now.minus(DISMISSED_RETENTION);
        Instant createdBefore = now.minus(UNREAD_RETENTION);
        entityManager.flush();
        run("delete from notifications_aud where id in (select id from notifications where " + EXPIRED + ")",
                readBefore, dismissedBefore, createdBefore);
        return run("delete from notifications where " + EXPIRED, readBefore, dismissedBefore, createdBefore);
    }

    private int run(String sql, Instant readBefore, Instant dismissedBefore, Instant createdBefore) {
        return entityManager.createNativeQuery(sql)
                .setParameter(1, readBefore)
                .setParameter(2, dismissedBefore)
                .setParameter(3, createdBefore)
                .executeUpdate();
    }
}
