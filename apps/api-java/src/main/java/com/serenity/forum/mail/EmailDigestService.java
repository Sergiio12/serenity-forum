package com.serenity.forum.mail;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.ApiException;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.RateLimitedException;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.security.RateLimiter;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.SettingsService;
import com.serenity.forum.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;

/**
 * The digest subscription and its double opt-in (ADR 0024). Settings asks;
 * the forum mails a confirmation link; only that link turns the row on. Every
 * digest carries an unsubscribe link that works without a session, because a
 * person who wants out must not have to log in to get out.
 */
@Service
public class EmailDigestService {

    /** The relay refused the confirmation: the member is told, nothing is stored as pending. */
    public static class MailUnavailableException extends ApiException {
        public MailUnavailableException(String message) {
            super(HttpStatus.SERVICE_UNAVAILABLE, message);
        }
    }

    static final Duration CONFIRM_TTL = Duration.ofHours(48);
    static final Duration UNSUBSCRIBE_TTL = Duration.ofDays(180);
    private static final int REQUESTS_PER_HOUR = 3;
    private static final Logger log = LoggerFactory.getLogger(EmailDigestService.class);

    private final EmailDigestSubscriptionRepository subscriptions;
    private final UserRepository users;
    private final OutboundMail mail;
    private final MailTokenService tokens;
    private final AuditService audit;
    private final RateLimiter limiter;
    private final SiteConfigService site;
    private final SettingsService settings;
    private final ServerMessages messages;
    private final String publicBaseUrl;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public EmailDigestService(EmailDigestSubscriptionRepository subscriptions, UserRepository users,
            OutboundMail mail, MailTokenService tokens, AuditService audit, RateLimiter limiter,
            SiteConfigService site, SettingsService settings, ServerMessages messages,
            @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl) {
        this.subscriptions = subscriptions;
        this.users = users;
        this.mail = mail;
        this.tokens = tokens;
        this.audit = audit;
        this.limiter = limiter;
        this.site = site;
        this.settings = settings;
        this.messages = messages;
        this.publicBaseUrl = publicBaseUrl.endsWith("/")
                ? publicBaseUrl.substring(0, publicBaseUrl.length() - 1) : publicBaseUrl;
    }

    /** Where this member stands, for Settings. */
    @Transactional(readOnly = true)
    public EmailDigestStateDto state(String username) {
        ForumUser user = requireUser(username);
        Optional<EmailDigestSubscription> row = subscriptions.findByUserId(user.getId());
        if (!mail.available() || row.isEmpty()) {
            return new EmailDigestStateDto(mail.available(), "off", null, null);
        }
        EmailDigestSubscription subscription = row.get();
        return new EmailDigestStateDto(true, subscription.isConfirmed() ? "active" : "pending",
                mask(user.getEmail()), subscription.getLastSentAt());
    }

    /**
     * Asks for the digest: creates (or revives) the pending row and mails the
     * confirmation link. Asking again while pending re-sends the link, within
     * the hourly budget; asking while active is a no-op.
     */
    @Transactional
    public EmailDigestStateDto subscribe(String username) {
        if (!mail.available()) {
            throw new ConflictException("Esta instalación no envía correo; el resumen semanal no está disponible.");
        }
        ForumUser user = requireUser(username);
        if (user.getEmail() == null || user.getEmail().isBlank()) {
            throw new BadRequestException("Tu cuenta no tiene una dirección de correo.");
        }
        EmailDigestSubscription subscription = subscriptions.findIncludingDeletedByUserId(user.getId())
                .orElseGet(EmailDigestSubscription::new);
        if (subscription.getId() != null && !subscription.isDeleted() && subscription.isConfirmed()) {
            return state(username);
        }
        String key = "digest-subscribe|" + user.getId();
        if (!limiter.tryAcquire(key, REQUESTS_PER_HOUR, Duration.ofHours(1))) {
            throw new RateLimitedException("Ya te hemos enviado el enlace de confirmación; revisa tu correo "
                    + "o espera un rato antes de pedir otro.", limiter.retryAfter(key));
        }
        sendConfirmation(user);
        subscription.setUser(user);
        subscription.setConfirmedAt(null);
        subscription.setLastSentAt(null);
        subscription.markRestored();
        subscriptions.save(subscription);
        audit.record(username, "digest_requested", "Resumen semanal pedido; enlace de confirmación enviado.");
        return state(username);
    }

    /** The link in the confirmation mail. Works without a session; 400 when the token is not good. */
    @Transactional
    public void confirm(String token) {
        String username = tokens.verify(token, MailTokenService.Purpose.CONFIRM)
                .map(MailTokenService.Claim::username)
                .orElseThrow(() -> new BadRequestException("El enlace no es válido o ha caducado. "
                        + "Pide otro desde Ajustes › Correo."));
        ForumUser user = requireUser(username);
        EmailDigestSubscription subscription = subscriptions.findByUserId(user.getId())
                .orElseThrow(() -> new BadRequestException("Esa petición ya no está en curso. "
                        + "Pide otra desde Ajustes › Correo."));
        if (!subscription.isConfirmed()) {
            subscription.setConfirmedAt(Instant.now());
            subscriptions.save(subscription);
            audit.record(username, "digest_confirmed", "Dirección confirmada; resumen semanal activo.");
        }
    }

    /** The link in every digest. Works without a session; idempotent. */
    @Transactional
    public void unsubscribe(String token) {
        String username = tokens.verify(token, MailTokenService.Purpose.UNSUBSCRIBE)
                .map(MailTokenService.Claim::username)
                .orElseThrow(() -> new BadRequestException("El enlace de baja no es válido o ha caducado. "
                        + "Puedes darte de baja desde Ajustes › Correo."));
        users.findByUsername(username).ifPresent(user -> remove(user, "enlace del correo"));
    }

    /** Opt-out from Settings, with a session. Idempotent. */
    @Transactional
    public void unsubscribeOwn(String username) {
        remove(requireUser(username), "Ajustes");
    }

    /**
     * The consent was for an address (ADR 0024): when the account moves to
     * another one, the subscription goes and the member opts in again from
     * Settings if they want the digest at the new mailbox. Idempotent.
     */
    @Transactional
    public void unsubscribeOnAddressChange(ForumUser user) {
        remove(user, "el cambio de dirección de correo");
    }

    /** The one-click unsubscribe link for this member, used in every digest. */
    String unsubscribeUrl(ForumUser user) {
        return publicBaseUrl + "/correo/baja?token="
                + tokens.issue(MailTokenService.Purpose.UNSUBSCRIBE, user.getUsername(), UNSUBSCRIBE_TTL);
    }

    private void remove(ForumUser user, String via) {
        subscriptions.findByUserId(user.getId()).ifPresent(subscription -> {
            subscription.markDeleted(user.getId());
            subscriptions.save(subscription);
            audit.record(user.getUsername(), "digest_unsubscribed", "Baja del resumen semanal desde " + via + ".");
        });
    }

    private void sendConfirmation(ForumUser user) {
        String siteName = site.current().siteName();
        String link = publicBaseUrl + "/correo/confirmar?token="
                + tokens.issue(MailTokenService.Purpose.CONFIRM, user.getUsername(), CONFIRM_TTL);
        // In the language saved in the account (ADR 0027); Spanish when none is.
        Locale locale = settings.localeOf(user);
        String text = messages.translate("Hola {0},", locale, user.getUsername()) + "\n\n"
                + messages.translate("Alguien —esperamos que tú— ha pedido recibir el resumen semanal de {0}"
                        + " en esta dirección.", locale, siteName) + "\n\n"
                + messages.translate("Para confirmarlo, abre este enlace (caduca en 48 horas):", locale)
                + "\n" + link + "\n\n"
                + messages.translate("Si no lo has pedido, no hagas nada: sin confirmación no se enviará"
                        + " ningún resumen.", locale) + "\n"
                + "\n--\n" + siteName + " · " + publicBaseUrl + "\n";
        try {
            mail.send(new OutboundMessage(user.getEmail(),
                    messages.translate("Confirma tu resumen semanal de {0}", locale, siteName), text, null));
        } catch (MailDeliveryException e) {
            log.warn("El relé rechazó el correo de confirmación del resumen para {}: {}", user.getUsername(),
                    e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
            throw new MailUnavailableException("No hemos podido enviar el correo de confirmación. "
                    + "Inténtalo más tarde.");
        }
    }

    private ForumUser requireUser(String username) {
        return users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    /** See {@link EmailAddresses#mask(String)}. */
    static String mask(String email) {
        return EmailAddresses.mask(email);
    }
}
