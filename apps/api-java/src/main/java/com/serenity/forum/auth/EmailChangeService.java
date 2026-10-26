package com.serenity.forum.auth;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.RateLimitedException;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.mail.EmailAddresses;
import com.serenity.forum.mail.EmailDigestService;
import com.serenity.forum.mail.MailDeliveryException;
import com.serenity.forum.mail.MailTokenService;
import com.serenity.forum.mail.OutboundMail;
import com.serenity.forum.mail.OutboundMessage;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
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

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;

/**
 * Moving an account to another mailbox (ADR 0046). The address is where the
 * recovery link and every security receipt go, so changing it is the most
 * consequential setting there is: the password proves the request, the new
 * mailbox proves itself by opening a link, and the old mailbox hears about
 * both steps while it can still act (S-81).
 *
 * <p>The link is bound to the password hash and the current address: a reset
 * of the password, or an earlier link that already moved the account, kills
 * it. An address another account holds gets the same {@code 202} as a free one
 * (S-18) and a note to its owner. Without outbound mail nothing can vouch for
 * the new mailbox, so the change applies on the password alone, as sign-up
 * does on that installation.</p>
 */
@Service
public class EmailChangeService {

    static final Duration LINK_TTL = Duration.ofHours(24);
    /** Change requests one account may make per hour. */
    static final int REQUESTS_PER_ACCOUNT_PER_HOUR = 3;

    private static final Logger log = LoggerFactory.getLogger(EmailChangeService.class);

    private final OutboundMail mail;
    private final MailTokenService tokens;
    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final SettingsService settings;
    private final SiteConfigService site;
    private final ServerMessages messages;
    private final AuditService audit;
    private final RateLimiter limiter;
    private final AccountSecurityMailer securityMail;
    private final EmailDigestService digest;
    private final ModerationService moderation;
    private final NotificationService notifications;
    private final String publicBaseUrl;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public EmailChangeService(OutboundMail mail, MailTokenService tokens, UserRepository users,
            PasswordEncoder passwordEncoder, SettingsService settings, SiteConfigService site,
            ServerMessages messages, AuditService audit, RateLimiter limiter, AccountSecurityMailer securityMail,
            EmailDigestService digest, ModerationService moderation, NotificationService notifications,
            @Value("${serenity.public-base-url:http://localhost:4200}") String publicBaseUrl) {
        this.mail = mail;
        this.tokens = tokens;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.settings = settings;
        this.site = site;
        this.messages = messages;
        this.audit = audit;
        this.limiter = limiter;
        this.securityMail = securityMail;
        this.digest = digest;
        this.moderation = moderation;
        this.notifications = notifications;
        this.publicBaseUrl = publicBaseUrl.endsWith("/")
                ? publicBaseUrl.substring(0, publicBaseUrl.length() - 1) : publicBaseUrl;
    }

    /**
     * Starts the move for the member behind {@code username}. 400 for a wrong
     * password or the address the account already has; 429 beyond the hourly
     * budget; otherwise the link goes out (or the change applies, without mail).
     */
    @Transactional
    public EmailChangeResponse request(String username, String currentPassword, String newEmail) {
        ForumUser user = users.findByUsername(username)
                .orElseThrow(() -> new BadRequestException("La sesión ya no corresponde a ninguna cuenta."));
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new BadRequestException("La contraseña actual no es correcta.");
        }
        String address = newEmail.trim();
        if (address.equalsIgnoreCase(user.getEmail())) {
            throw new BadRequestException("Esa ya es la dirección de tu cuenta.");
        }
        if (!limiter.tryAcquire("change-email|" + user.getId(), REQUESTS_PER_ACCOUNT_PER_HOUR, Duration.ofHours(1))) {
            throw new RateLimitedException("Has pedido demasiados cambios de correo seguidos; inténtalo dentro de "
                    + "una hora.", Duration.ofHours(1));
        }
        if (!mail.available()) {
            if (users.existsByEmailIgnoreCase(address)) {
                throw new ConflictException("Ese correo electrónico ya está registrado.");
            }
            apply(user, address, "desde una sesión abierta con la contraseña; el foro no tiene correo saliente");
            return new EmailChangeResponse(false, EmailAddresses.mask(address));
        }
        if (users.existsByEmailIgnoreCase(address)) {
            users.findByUsernameIgnoreCaseOrEmailIgnoreCase(address, address).ifPresent(this::tellAddressOwner);
            audit.record(username, "email_change_requested", "Cambio de correo pedido hacia una dirección que ya "
                    + "tiene cuenta; aviso a su dueño, nada cambiado.");
            return new EmailChangeResponse(true, EmailAddresses.mask(user.getEmail()));
        }
        sendLink(user, address);
        audit.record(username, "email_change_requested", "Cambio de correo pedido: enlace enviado a "
                + EmailAddresses.mask(address) + "; la dirección actual sigue hasta que se abra.");
        securityMail.tell(user, AccountSecurityMailer.Event.EMAIL_CHANGE_REQUESTED, Instant.now(),
                EmailAddresses.mask(address));
        return new EmailChangeResponse(true, EmailAddresses.mask(user.getEmail()));
    }

    /**
     * The same move started by an administrator for a member who lost both
     * the mailbox and, usually, the password (ADR 0046): after checking out of
     * band who is asking, the admin names the new address and the link goes
     * there; the member confirms it without a session and can then recover
     * the password at the new mailbox. Never on oneself, never without mail,
     * 409 for an address another account holds (the console already knows
     * the addresses it manages). Logged in the moderation trail with the
     * reason; the old mailbox and the bell hear about it.
     */
    @Transactional
    public void requestByStaff(String adminUsername, String targetUsername, String newEmail, String reason) {
        ForumUser admin = users.findByUsername(adminUsername)
                .orElseThrow(() -> new NotFoundException("Usuario", adminUsername));
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede cambiar el correo de otra cuenta.");
        }
        if (admin.getUsername().equalsIgnoreCase(targetUsername)) {
            throw new BadRequestException("Tu propio correo se cambia desde Ajustes con tu contraseña.");
        }
        if (!mail.available()) {
            throw new BadRequestException("Sin correo saliente no hay forma de que el buzón nuevo confirme que es "
                    + "suyo; configura el relé antes.");
        }
        ForumUser target = users.findByUsernameIgnoreCase(targetUsername)
                .filter(user -> !user.isDeleted())
                .orElseThrow(() -> new NotFoundException("Usuario", targetUsername));
        String address = newEmail.trim();
        if (address.equalsIgnoreCase(target.getEmail())) {
            throw new BadRequestException("Esa ya es la dirección de esa cuenta.");
        }
        if (users.existsByEmailIgnoreCase(address)) {
            throw new ConflictException("Ese correo electrónico ya está registrado.");
        }
        if (!limiter.tryAcquire("change-email|" + target.getId(), REQUESTS_PER_ACCOUNT_PER_HOUR,
                Duration.ofHours(1))) {
            throw new RateLimitedException("Esa cuenta ya tiene varios enlaces de cambio de correo en marcha; "
                    + "espera una hora.", Duration.ofHours(1));
        }
        sendLink(target, address);
        String note = reason == null || reason.isBlank() ? "" : " Motivo: " + reason.trim();
        moderation.log(adminUsername, ModAction.CHANGE_EMAIL, "USUARIO", target.getUsername(),
                "Enlace de cambio de correo enviado a " + EmailAddresses.mask(address) + "." + note);
        audit.record(adminUsername, "email_change_requested", "Cambio de correo de " + target.getUsername()
                + " pedido por la administración: enlace enviado a " + EmailAddresses.mask(address)
                + "; la dirección actual sigue hasta que se abra." + note);
        securityMail.tell(target, AccountSecurityMailer.Event.EMAIL_CHANGE_REQUESTED_BY_STAFF, Instant.now(),
                EmailAddresses.mask(address));
        notifications.notify(target, admin, NotificationType.SECURITY, null, null, Notice.of(
                "La administración ha enviado a tu nueva dirección el enlace para cambiar el correo de tu cuenta, "
                        + "a petición tuya. Si no lo pediste, cambia la contraseña ahora y escribe al equipo."));
    }

    /**
     * The link in the mail to the new address. Moves the account; 400 when the
     * token is not good, the password or the address changed since, or the
     * address was taken meanwhile.
     */
    @Transactional
    public void confirm(String token) {
        MailTokenService.Claim claim = tokens.verify(token, MailTokenService.Purpose.CHANGE_EMAIL)
                .orElseThrow(EmailChangeService::staleLink);
        ForumUser user = users.findByUsernameForUpdate(claim.username()).filter(found -> !found.isDeleted())
                .orElseThrow(EmailChangeService::staleLink);
        String binding = claim.binding();
        int colon = binding == null ? -1 : binding.indexOf(':');
        if (colon <= 0 || !MessageDigest.isEqual(binding.substring(0, colon).getBytes(StandardCharsets.UTF_8),
                stateOf(user).getBytes(StandardCharsets.UTF_8))) {
            throw staleLink();
        }
        String address = binding.substring(colon + 1);
        if (users.existsByEmailIgnoreCase(address)) {
            throw staleLink();
        }
        // The receipt goes to the mailbox the account is leaving, while it is still the account's.
        securityMail.tell(user, AccountSecurityMailer.Event.EMAIL_CHANGED, Instant.now(), EmailAddresses.mask(address));
        apply(user, address, "confirmado desde el enlace enviado a la nueva dirección");
    }

    private void apply(ForumUser user, String address, String how) {
        String previous = EmailAddresses.mask(user.getEmail());
        user.setEmail(address);
        user.setEmailVerifiedAt(Instant.now());
        users.save(user);
        digest.unsubscribeOnAddressChange(user);
        audit.record(user.getUsername(), "email_changed", "Dirección de correo cambiada (" + how + "): "
                + previous + " → " + EmailAddresses.mask(address) + ".");
    }

    private void sendLink(ForumUser user, String address) {
        String siteName = site.current().siteName();
        Locale locale = settings.localeOf(user);
        String link = publicBaseUrl + "/correo/cambiar?token=" + tokens.issue(
                MailTokenService.Purpose.CHANGE_EMAIL, user.getUsername(), LINK_TTL, stateOf(user) + ":" + address);
        String text = messages.translate("Hola {0},", locale, user.getUsername()) + "\n\n"
                + messages.translate("Has pedido que tu cuenta en {0} pase a usar esta dirección de correo. Para "
                        + "confirmarlo, abre este enlace (caduca en 24 horas y solo sirve una vez):", locale, siteName)
                + "\n" + link + "\n\n"
                + messages.translate("Si no has sido tú, no hagas nada: la cuenta seguirá con su dirección actual.",
                        locale) + "\n"
                + signature(siteName);
        try {
            mail.send(new OutboundMessage(address, messages.translate("Confirma tu nuevo correo en {0}", locale,
                    siteName), text, null));
        } catch (MailDeliveryException e) {
            log.warn("El relé rechazó el correo de cambio de dirección para {}: {}", user.getUsername(),
                    e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
            throw new EmailVerificationService.MailUnavailableException();
        }
    }

    /** Best effort: the owner of a taken address hears that somebody tried to claim it. */
    private void tellAddressOwner(ForumUser owner) {
        if (owner.isDeleted()) {
            return;
        }
        String siteName = site.current().siteName();
        Locale locale = settings.localeOf(owner);
        String text = messages.translate("Hola,", locale) + "\n\n"
                + messages.translate("Alguien ha intentado pasar otra cuenta de {0} a esta dirección de correo, que "
                        + "ya es la tuya. No se ha cambiado nada.", locale, siteName) + "\n\n"
                + messages.translate("Si no has sido tú, no hace falta que hagas nada.", locale) + "\n"
                + signature(siteName);
        try {
            mail.send(new OutboundMessage(owner.getEmail(), messages.translate("Ya tienes una cuenta en {0}", locale,
                    siteName), text, null));
        } catch (MailDeliveryException e) {
            log.warn("El relé rechazó el aviso de dirección ya usada: {}",
                    e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
        }
    }

    /** The state the link is bound to: the password and the address at the time of the request. */
    private static String stateOf(ForumUser user) {
        return MailTokenService.bindingOf(user.getPasswordHash() + "|" + user.getEmail());
    }

    private String signature(String siteName) {
        return "\n--\n" + siteName + " · " + publicBaseUrl + "\n";
    }

    private static BadRequestException staleLink() {
        return new BadRequestException("El enlace no es válido, ha caducado o ya se usó. Pide el cambio de nuevo "
                + "desde Ajustes.");
    }
}
