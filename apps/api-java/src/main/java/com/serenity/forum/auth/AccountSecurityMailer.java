package com.serenity.forum.auth;

import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.mail.MailDeliveryException;
import com.serenity.forum.mail.OutboundMail;
import com.serenity.forum.mail.OutboundMessage;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.SettingsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

/**
 * Tells the owner of an account, by mail, that something changed which only
 * the owner should have been able to change: the password, the second
 * factor, a request to leave. The security trail records all of it already,
 * but a trail is read after the fact; the mail is what lets somebody whose
 * password was phished notice the takeover while the mailbox —and with it
 * the reset link— is still theirs. Best effort: no mailbox or no relay means
 * no mail, never an error for the action that triggered it.
 */
@Component
public class AccountSecurityMailer {

    /** What happened; each value is one subject and one explanation. */
    public enum Event {
        PASSWORD_CHANGED, TOTP_ENABLED, TOTP_DISABLED, DELETION_REQUESTED, PASSKEY_ADDED, PASSKEY_REMOVED
    }

    private static final Logger log = LoggerFactory.getLogger(AccountSecurityMailer.class);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZoneOffset.UTC);

    private final OutboundMail mail;
    private final SettingsService settings;
    private final SiteConfigService site;
    private final ServerMessages messages;

    public AccountSecurityMailer(OutboundMail mail, SettingsService settings, SiteConfigService site,
            ServerMessages messages) {
        this.mail = mail;
        this.settings = settings;
        this.site = site;
        this.messages = messages;
    }

    /** Mails {@code user} about {@code event}; {@code when} only matters for a deletion date. */
    public void tell(ForumUser user, Event event, Instant when) {
        if (!mail.available() || user.getEmail() == null || user.getEmail().isBlank()) {
            return;
        }
        Locale locale = settings.localeOf(user);
        String siteName = site.current().siteName();
        String text = messages.translate("Hola {0},", locale, user.getUsername()) + "\n\n"
                + body(event, locale, siteName, when) + "\n\n"
                + messages.translate("Si no has pedido este cambio, cambia tu contraseña ahora mismo y avisa al "
                        + "equipo.", locale) + "\n";
        try {
            mail.send(new OutboundMessage(user.getEmail(), subject(event, locale, siteName), text, null));
        } catch (MailDeliveryException e) {
            log.warn("El relé rechazó el aviso de seguridad {} para {}: {}", event, user.getUsername(),
                    e.getCause() == null ? e.getMessage() : e.getCause().getMessage());
        }
    }

    private String subject(Event event, Locale locale, String siteName) {
        return switch (event) {
            case PASSWORD_CHANGED -> messages.translate("Contraseña cambiada en {0}", locale, siteName);
            case TOTP_ENABLED -> messages.translate("Verificación en dos pasos activada en {0}", locale, siteName);
            case TOTP_DISABLED -> messages.translate("Verificación en dos pasos desactivada en {0}", locale,
                    siteName);
            case DELETION_REQUESTED -> messages.translate("Baja de tu cuenta en {0} pedida", locale, siteName);
            case PASSKEY_ADDED -> messages.translate("Llave de acceso añadida en {0}", locale, siteName);
            case PASSKEY_REMOVED -> messages.translate("Llave de acceso retirada en {0}", locale, siteName);
        };
    }

    private String body(Event event, Locale locale, String siteName, Instant when) {
        return switch (event) {
            case PASSWORD_CHANGED -> messages.translate("La contraseña de tu cuenta en {0} acaba de cambiarse "
                    + "desde una sesión abierta y las demás sesiones se han cerrado.", locale, siteName);
            case TOTP_ENABLED -> messages.translate("La verificación en dos pasos de tu cuenta en {0} acaba de "
                    + "activarse: a partir de ahora entrar pide también el código de la aplicación.", locale,
                    siteName);
            case TOTP_DISABLED -> messages.translate("La verificación en dos pasos de tu cuenta en {0} acaba de "
                    + "desactivarse desde una sesión abierta: ahora basta la contraseña para entrar.", locale,
                    siteName);
            case DELETION_REQUESTED -> messages.translate("Has pedido la baja de tu cuenta en {0}. Se aplicará el "
                    + "{1}; hasta entonces puedes cancelarla desde Ajustes y no se tocará nada.", locale, siteName,
                    when == null ? "" : DAY.format(when));
            case PASSKEY_ADDED -> messages.translate("Acaba de registrarse una llave de acceso en tu cuenta en {0} "
                    + "desde una sesión abierta: a partir de ahora entrar pide también esa llave o tu código.", locale,
                    siteName);
            case PASSKEY_REMOVED -> messages.translate("Acaba de retirarse una llave de acceso de tu cuenta en {0} "
                    + "desde una sesión abierta.", locale, siteName);
        };
    }
}
