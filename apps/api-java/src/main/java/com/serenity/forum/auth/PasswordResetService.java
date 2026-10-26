package com.serenity.forum.auth;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.mail.MailDeliveryException;
import com.serenity.forum.mail.MailTokenService;
import com.serenity.forum.mail.OutboundMail;
import com.serenity.forum.mail.OutboundMessage;
import com.serenity.forum.security.RateLimiter;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.SettingsService;
import com.serenity.forum.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * "I forgot my password" (ADR 0036). Only when the forum can send mail; the
 * request answers the same for every identifier —"if that account exists, we
 * have written to it"— and the mail is handed to a background thread so the
 * answer takes the same time whether or not there was anybody to write to.
 *
 * <p>The link carries a token bound to a digest of the current password
 * hash: it dies the moment the password changes, by this link or any other
 * way, so it works once and an old mail is harmless. It opens no session:
 * after the change the person signs in as always, second factor included.</p>
 */
@Service
public class PasswordResetService {

    static final Duration LINK_TTL = Duration.ofHours(1);
    /** Links mailed to one account per hour, whoever asks. */
    static final int REQUESTS_PER_ACCOUNT_PER_HOUR = 3;
    private static final Logger log = LoggerFactory.getLogger(PasswordResetService.class);

    private final OutboundMail mail;
    private final SessionRevoker sessions;
    private final AccountSecurityMailer securityMail;
    private final MailTokenService tokens;
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final SettingsService settings;
    private final SiteConfigService site;
    private final ServerMessages messages;
    private final AuditService audit;
    private final RateLimiter limiter;
    private final EmailVerificationService verification;
    private final String publicBaseUrl;
    /** One daemon thread, in order: the request thread never waits for the relay. */
    private final ExecutorService delivery = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "password-reset-mail");
        thread.setDaemon(true);
        return thread;
    });

    @SuppressWarnings("checkstyle:ParameterNumber")
    public PasswordResetService(OutboundMail mail, MailTokenService tokens, UserRepository users,
            PasswordEncoder passwordEncoder, SettingsService settings, SiteConfigService site,
            ServerMessages messages, AuditService audit, RateLimiter limiter, EmailVerificationService verification,
            SessionRevoker sessions, AccountSecurityMailer securityMail,
            @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl) {
        this.sessions = sessions;
        this.securityMail = securityMail;
        this.mail = mail;
        this.tokens = tokens;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.settings = settings;
        this.site = site;
        this.messages = messages;
        this.audit = audit;
        this.limiter = limiter;
        this.verification = verification;
        this.publicBaseUrl = publicBaseUrl.endsWith("/")
                ? publicBaseUrl.substring(0, publicBaseUrl.length() - 1) : publicBaseUrl;
    }

    /** Whether the forum can offer the recovery at all: exactly when it can send mail. */
    public boolean available() {
        return mail.available();
    }

    /**
     * Mails the link to the account behind {@code identifier} (username or
     * address), if there is one that can use it; returns nothing either way.
     * A pending sign-up gets its activation link instead (it has no password
     * to recover yet); a deleted account gets nothing.
     */
    @Transactional(readOnly = true)
    public void request(String identifier) {
        if (!available()) {
            throw new BadRequestException("Este foro no tiene correo saliente: escribe al equipo para "
                    + "recuperar tu cuenta.");
        }
        String key = identifier == null ? "" : identifier.trim();
        Optional<ForumUser> found = key.isEmpty() ? Optional.empty()
                : users.findByUsernameIgnoreCaseOrEmailIgnoreCase(key, key).filter(user -> !user.isDeleted());
        if (found.isEmpty()) {
            return;
        }
        ForumUser user = found.get();
        if (!user.isEmailVerified()) {
            verification.resendLink(user);
            return;
        }
        if (!limiter.tryAcquire("password-reset|" + user.getId(), REQUESTS_PER_ACCOUNT_PER_HOUR,
                Duration.ofHours(1))) {
            return;
        }
        OutboundMessage message = compose(user);
        delivery.execute(() -> {
            try {
                mail.send(message);
            } catch (MailDeliveryException e) {
                log.warn("El relé rechazó el correo de restablecimiento para {}: {}", user.getUsername(),
                        e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
            }
        });
    }

    /**
     * The link in the mail. Sets the new password, kills every session and
     * the link itself (the binding no longer matches); 400 when the token is
     * not good, already used or the account is gone.
     */
    @Transactional
    public void confirm(String token, String newPassword) {
        MailTokenService.Claim claim = tokens.verify(token, MailTokenService.Purpose.RESET_PASSWORD)
                .orElseThrow(PasswordResetService::staleLink);
        ForumUser user = users.findByUsernameForUpdate(claim.username()).orElseThrow(PasswordResetService::staleLink);
        if (!claim.boundTo(MailTokenService.bindingOf(user.getPasswordHash()))) {
            throw staleLink();
        }
        PasswordPolicy.require(newPassword, user.getUsername(), user.getEmail());
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        sessions.revokeAll(user);
        users.save(user);
        audit.record(user.getUsername(), "password_reset",
                "Contraseña restablecida desde el enlace del correo; todas las sesiones quedaron invalidadas.");
        // The receipt (S-75): the link reached this mailbox, but whoever used
        // it may not be its owner. A second message leaves a trace the owner
        // reads later, the same way a change from inside a session does.
        securityMail.tell(user, AccountSecurityMailer.Event.PASSWORD_RESET, null);
    }

    private OutboundMessage compose(ForumUser user) {
        String siteName = site.current().siteName();
        Locale locale = settings.localeOf(user);
        String link = publicBaseUrl + "/correo/contrasena?token=" + tokens.issue(
                MailTokenService.Purpose.RESET_PASSWORD, user.getUsername(), LINK_TTL,
                MailTokenService.bindingOf(user.getPasswordHash()));
        String text = messages.translate("Hola {0},", locale, user.getUsername()) + "\n\n"
                + messages.translate("Alguien ha pedido restablecer la contraseña de tu cuenta en {0}. Si has "
                        + "sido tú, abre este enlace (caduca en una hora y solo sirve una vez):", locale, siteName)
                + "\n" + link + "\n\n"
                + messages.translate("Si no has sido tú, no hagas nada: tu contraseña sigue siendo la misma y "
                        + "nadie puede cambiarla sin este correo.", locale) + "\n"
                + "\n--\n" + siteName + " · " + publicBaseUrl + "\n";
        return new OutboundMessage(user.getEmail(),
                messages.translate("Restablece tu contraseña en {0}", locale, siteName), text, null);
    }

    private static BadRequestException staleLink() {
        return new BadRequestException("El enlace no es válido, ha caducado o ya se usó. "
                + "Pide otro desde «¿Olvidaste tu contraseña?».");
    }
}
