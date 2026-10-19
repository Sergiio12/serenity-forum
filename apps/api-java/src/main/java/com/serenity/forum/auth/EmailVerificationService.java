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
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;

/**
 * Confirmation of the e-mail address at registration (security audit S-18,
 * ADR 0035). Only when the forum can send mail: without a relay the sign-up
 * keeps opening the session straight away, exactly as before.
 *
 * <p>With a relay, the sign-up answers the same whether the address was free
 * or already registered —"we have written to you"— and the mailbox decides:
 * a new account gets the link that turns it on; an address that already had
 * an account gets a note saying so. A stranger probing the form learns
 * nothing; the owner of the address learns everything.</p>
 */
@Service
public class EmailVerificationService {

    /** The relay refused the mail: the account is not created, the person is told. */
    public static class MailUnavailableException extends com.serenity.forum.common.ApiException {
        public MailUnavailableException() {
            super(HttpStatus.SERVICE_UNAVAILABLE, "No hemos podido enviar el correo de confirmación. "
                    + "Inténtalo de nuevo en unos minutos.");
        }
    }

    static final Duration LINK_TTL = Duration.ofHours(48);
    /** Links re-sent to one account per hour (a login attempt while pending re-sends one). */
    static final int RESENDS_PER_HOUR = 3;
    private static final Logger log = LoggerFactory.getLogger(EmailVerificationService.class);

    private final OutboundMail mail;
    private final MailTokenService tokens;
    private final UserRepository users;
    private final SettingsService settings;
    private final SiteConfigService site;
    private final ServerMessages messages;
    private final AuditService audit;
    private final RateLimiter limiter;
    private final String publicBaseUrl;
    private final boolean enabled;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public EmailVerificationService(OutboundMail mail, MailTokenService tokens, UserRepository users,
            SettingsService settings, SiteConfigService site, ServerMessages messages, AuditService audit,
            RateLimiter limiter, @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl,
            @Value("${serenity.mail.verify-registration:true}") boolean enabled) {
        this.mail = mail;
        this.tokens = tokens;
        this.users = users;
        this.settings = settings;
        this.site = site;
        this.messages = messages;
        this.audit = audit;
        this.limiter = limiter;
        this.enabled = enabled;
        this.publicBaseUrl = publicBaseUrl.endsWith("/")
                ? publicBaseUrl.substring(0, publicBaseUrl.length() - 1) : publicBaseUrl;
    }

    /**
     * Whether sign-ups wait for the link: when the forum can send mail and the
     * operator has not switched it off ({@code serenity.mail.verify-registration}).
     */
    public boolean required() {
        return enabled && mail.available();
    }

    /** Mails the link that turns a new account on. Throws when the relay refuses it. */
    public void sendLink(ForumUser user) {
        String siteName = site.current().siteName();
        Locale locale = settings.localeOf(user);
        String link = publicBaseUrl + "/correo/verificar?token="
                + tokens.issue(MailTokenService.Purpose.VERIFY_EMAIL, user.getUsername(), LINK_TTL);
        String text = messages.translate("Hola {0},", locale, user.getUsername()) + "\n\n"
                + messages.translate("Gracias por unirte a {0}. Para activar tu cuenta, abre este enlace "
                        + "(caduca en 48 horas):", locale, siteName) + "\n" + link + "\n\n"
                + messages.translate("Si no has creado esta cuenta, no hagas nada: sin confirmación se "
                        + "borrará sola en unos días.", locale) + "\n"
                + signature(siteName);
        deliver(user, messages.translate("Activa tu cuenta en {0}", locale, siteName), text, true);
    }

    /**
     * Tells the owner of an address that somebody tried to register it again.
     * Never fails the request: the answer must not depend on this mail. The
     * note fits the account behind the address: a pending sign-up gets its
     * activation link again (within the hourly budget) instead of being told
     * to use a password that cannot open anything yet; a deleted account
     * (ADR 0018) is told the address belonged to one, without a username that
     * no longer answers.
     */
    public void notifyExistingAccount(ForumUser owner) {
        if (!owner.isDeleted() && !owner.isEmailVerified()) {
            resendLink(owner);
            return;
        }
        String siteName = site.current().siteName();
        Locale locale = settings.localeOf(owner);
        String body = owner.isDeleted()
                ? messages.translate("Alguien ha intentado crear una cuenta en {0} con esta dirección, que "
                        + "estuvo vinculada a una cuenta ya eliminada. Si has sido tú y quieres volver, "
                        + "escribe al equipo desde el foro.", locale, siteName)
                : messages.translate("Alguien ha intentado crear una cuenta en {0} con esta dirección, que ya "
                        + "es la tuya (usuario «{1}»). Si has sido tú, entra con tu contraseña habitual; si no "
                        + "recuerdas tus datos, escribe al equipo desde el foro.", locale, siteName,
                        owner.getUsername());
        String greeting = owner.isDeleted() ? messages.translate("Hola,", locale)
                : messages.translate("Hola {0},", locale, owner.getUsername());
        String text = greeting + "\n\n" + body + "\n\n"
                + messages.translate("Si no has sido tú, no hace falta que hagas nada: no se ha creado ninguna "
                        + "cuenta.", locale) + "\n"
                + signature(siteName);
        deliver(owner, messages.translate("Ya tienes una cuenta en {0}", locale, siteName), text, false);
    }

    /**
     * Re-sends the link to a pending account whose password was just typed
     * right, within the hourly budget; silently skips when the budget is spent.
     */
    public void resendLink(ForumUser user) {
        if (!limiter.tryAcquire("verify-email|" + user.getId(), RESENDS_PER_HOUR, Duration.ofHours(1))) {
            return;
        }
        try {
            sendLink(user);
        } catch (MailUnavailableException unavailable) {
            log.warn("No se pudo reenviar el enlace de verificación a {}", user.getUsername());
        }
    }

    /**
     * The link in the mail. Marks the address confirmed and returns the member
     * so the caller can open the session; 400 when the token is not good or
     * the account is gone. The link works exactly once: a signed token that
     * kept opening sessions for 48 hours would be a password in a URL (S-19),
     * so once the account is active the only way in is the password.
     */
    @Transactional
    public ForumUser verify(String token) {
        String username = tokens.verify(token, MailTokenService.Purpose.VERIFY_EMAIL)
                .map(MailTokenService.Claim::username)
                .orElseThrow(() -> new BadRequestException("El enlace no es válido o ha caducado. "
                        + "Vuelve a registrarte para recibir otro."));
        ForumUser user = users.findByUsername(username)
                .orElseThrow(() -> new BadRequestException("Esa cuenta ya no existe. Vuelve a registrarte."));
        if (user.isEmailVerified()) {
            throw new BadRequestException("Esa cuenta ya está activada: entra con tu usuario y tu contraseña.");
        }
        user.setEmailVerifiedAt(Instant.now());
        users.save(user);
        audit.record(username, "email_verified", "Dirección de correo confirmada; cuenta activa.");
        return user;
    }

    /** The pending account behind a username, if any. */
    public Optional<ForumUser> pending(String username) {
        return users.findByUsername(username).filter(user -> !user.isEmailVerified());
    }

    private void deliver(ForumUser user, String subject, String text, boolean mustArrive) {
        try {
            mail.send(new OutboundMessage(user.getEmail(), subject, text, null));
        } catch (MailDeliveryException e) {
            log.warn("El relé rechazó el correo «{}» para {}: {}", subject, user.getUsername(),
                    e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
            if (mustArrive) {
                throw new MailUnavailableException();
            }
        }
    }

    private String signature(String siteName) {
        return "\n--\n" + siteName + " · " + publicBaseUrl + "\n";
    }
}
