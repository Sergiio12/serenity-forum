package com.serenity.forum.mail;

import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.user.ForumUser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * The weekly run (ADR 0024). Goes through the confirmed subscriptions that have
 * not had a digest in six days, composes each one, skips the empty ones and
 * hands the rest to the relay one by one: a recipient the relay refuses is
 * logged and does not stop the others. {@code lastSentAt} is stamped only on
 * delivery, so a failed recipient is retried next run.
 */
@Component
public class EmailDigestScheduler {

    private static final Logger log = LoggerFactory.getLogger(EmailDigestScheduler.class);
    private static final Duration MIN_GAP = Duration.ofDays(6);

    private final EmailDigestSubscriptionRepository subscriptions;
    private final EmailDigestComposer composer;
    private final EmailDigestService digests;
    private final NotificationService notifications;
    private final OutboundMail mail;
    private final MailProperties properties;

    public EmailDigestScheduler(EmailDigestSubscriptionRepository subscriptions, EmailDigestComposer composer,
            EmailDigestService digests, NotificationService notifications, OutboundMail mail,
            MailProperties properties) {
        this.subscriptions = subscriptions;
        this.composer = composer;
        this.digests = digests;
        this.notifications = notifications;
        this.mail = mail;
        this.properties = properties;
    }

    /** The scheduled run; a no-op unless {@code serenity.mail.digest.enabled} is on. */
    @Scheduled(cron = "${serenity.mail.digest.cron:0 0 9 * * MON}")
    public void scheduled() {
        if (!properties.digest().enabled()) {
            return;
        }
        DigestRunReportDto report = run();
        log.info("Resumen semanal: {} candidatos, {} enviados, {} sin novedades, {} fallidos.",
                report.candidates(), report.sent(), report.skipped(), report.failed());
    }

    /**
     * One run, now. Also what the operator triggers by hand; it respects the
     * same six-day gap, so running it twice does not mail anybody twice.
     */
    @Transactional
    public DigestRunReportDto run() {
        if (!mail.available()) {
            return new DigestRunReportDto(0, 0, 0, 0);
        }
        Instant now = Instant.now();
        Instant since = now.minus(Duration.ofDays(properties.digest().lookbackDays()));
        List<EmailDigestSubscription> due = subscriptions.findDue(now.minus(MIN_GAP),
                PageRequest.of(0, properties.digest().maxPerRun()));
        int sent = 0;
        int skipped = 0;
        int failed = 0;
        for (EmailDigestSubscription subscription : due) {
            ForumUser user = subscription.getUser();
            Instant from = subscription.getLastSentAt() == null || subscription.getLastSentAt().isBefore(since)
                    ? since : subscription.getLastSentAt();
            var digest = composer.compose(user, from, notifications.unreadCount(user.getUsername()));
            if (digest.isEmpty()) {
                skipped++;
                continue;
            }
            String unsubscribe = digests.unsubscribeUrl(user);
            try {
                mail.send(new OutboundMessage(user.getEmail(), composer.subject(user),
                        composer.render(user, digest.get(), unsubscribe), unsubscribe));
                subscription.setLastSentAt(now);
                subscriptions.save(subscription);
                sent++;
            } catch (MailDeliveryException e) {
                failed++;
                log.warn("Resumen semanal no entregado a {}: {}", user.getUsername(),
                        e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
            }
        }
        return new DigestRunReportDto(due.size(), sent, skipped, failed);
    }
}
