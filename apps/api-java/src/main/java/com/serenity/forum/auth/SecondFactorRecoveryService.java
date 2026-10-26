package com.serenity.forum.auth;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.mail.MailDeliveryException;
import com.serenity.forum.mail.OutboundMail;
import com.serenity.forum.mail.OutboundMessage;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.SettingsService;
import com.serenity.forum.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

/**
 * The way back for a member who lost the authenticator (ADR 0037). There
 * are no recovery codes: an administrator, after checking out of band that
 * the person asking is the owner, clears the second factor. The account
 * then opens with the password alone, every session is revoked, and the
 * owner learns about it three ways —bell, mail when there is one, and the
 * security trail— so a reset nobody asked for cannot pass unnoticed.
 */
@Service
public class SecondFactorRecoveryService {

    private static final Logger log = LoggerFactory.getLogger(SecondFactorRecoveryService.class);
    private static final String TARGET_USER = "USUARIO";

    private final UserRepository users;
    private final ModerationService moderation;
    private final NotificationService notifications;
    private final AuditService audit;
    private final OutboundMail mail;
    private final SettingsService settings;
    private final SiteConfigService site;
    private final ServerMessages messages;
    private final SessionRevoker sessions;
    private final PasskeyService passkeys;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public SecondFactorRecoveryService(UserRepository users, ModerationService moderation,
            NotificationService notifications, AuditService audit, OutboundMail mail, SettingsService settings,
            SiteConfigService site, ServerMessages messages, SessionRevoker sessions, PasskeyService passkeys) {
        this.sessions = sessions;
        this.passkeys = passkeys;
        this.users = users;
        this.moderation = moderation;
        this.notifications = notifications;
        this.audit = audit;
        this.mail = mail;
        this.settings = settings;
        this.site = site;
        this.messages = messages;
    }

    /**
     * Clears the TOTP of {@code targetUsername}. Administrator only; never
     * on oneself (that is what the code in Settings is for); 400 when the
     * account has no second factor, so the console learns nothing it did not
     * already know.
     */
    @Transactional
    public void reset(String targetUsername, String adminUsername) {
        ForumUser admin = users.findByUsername(adminUsername)
                .orElseThrow(() -> new NotFoundException("Usuario", adminUsername));
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede restablecer la verificación en dos pasos.");
        }
        if (admin.getUsername().equalsIgnoreCase(targetUsername)) {
            throw new BadRequestException("Tu propia verificación se desactiva desde Ajustes con el código actual.");
        }
        ForumUser target = users.findByUsernameIgnoreCase(targetUsername)
                .filter(user -> !user.isDeleted())
                .orElseThrow(() -> new NotFoundException("Usuario", targetUsername));
        if (!target.isTotpEnabled() && !passkeys.hasAny(target)) {
            throw new BadRequestException("Esa cuenta no tiene la verificación en dos pasos activa.");
        }
        target.setTotpEnabled(false);
        target.setTotpSecret(null);
        // The passkeys go with the code: a reset leaves the account on its password alone (ADR 0043).
        int keysRemoved = passkeys.removeAll(target);
        // Whoever held a session dies with the factor: the owner signs in again with the password.
        sessions.revokeAll(target);
        users.save(target);
        moderation.log(adminUsername, ModAction.RESET_SECOND_FACTOR, TARGET_USER, target.getUsername(), null);
        audit.record(adminUsername, "totp_reset", "Verificación en dos pasos restablecida a " + target.getUsername()
                + (keysRemoved == 0 ? "" : " (" + keysRemoved + " llave(s) de acceso retiradas)")
                + "; todas sus sesiones quedaron invalidadas.");
        notifications.notify(target, admin, NotificationType.SECURITY, null, null, Notice.of(
                "La administración ha desactivado tu verificación en dos pasos a petición tuya. Si no la pediste, "
                        + "cambia la contraseña ahora y escribe al equipo."));
        tell(target);
    }

    private void tell(ForumUser target) {
        if (!mail.available() || target.getEmail() == null || target.getEmail().isBlank()) {
            return;
        }
        Locale locale = settings.localeOf(target);
        String siteName = site.current().siteName();
        String text = messages.translate("Hola {0},", locale, target.getUsername()) + "\n\n"
                + messages.translate("La administración de {0} ha desactivado la verificación en dos pasos de tu "
                        + "cuenta y ha cerrado todas tus sesiones. Puedes entrar con tu contraseña y volver a "
                        + "activarla desde Ajustes.", locale, siteName) + "\n\n"
                + messages.translate("Si no has pedido este cambio, cambia tu contraseña ahora mismo y avisa al "
                        + "equipo.", locale) + "\n";
        try {
            mail.send(new OutboundMessage(target.getEmail(),
                    messages.translate("Verificación en dos pasos desactivada en {0}", locale, siteName), text, null));
        } catch (MailDeliveryException e) {
            log.warn("El relé rechazó el aviso de restablecimiento del segundo factor para {}: {}",
                    target.getUsername(), e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
        }
    }
}
