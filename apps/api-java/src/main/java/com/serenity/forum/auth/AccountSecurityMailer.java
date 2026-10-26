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
        PASSWORD_CHANGED, PASSWORD_RESET, TOTP_ENABLED, TOTP_DISABLED, DELETION_REQUESTED, PASSKEY_ADDED,
        PASSKEY_REMOVED, NEW_SIGN_IN, DATA_EXPORTED, EMAIL_CHANGE_REQUESTED, EMAIL_CHANGE_REQUESTED_BY_STAFF,
        EMAIL_CHANGED
    }

    private static final Logger log = LoggerFactory.getLogger(AccountSecurityMailer.class);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
            .withZone(ZoneOffset.UTC);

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
        tell(user, event, when, null);
    }

    /**
     * Same, with a detail the body quotes: the address of a sign-in from a
     * place the account had never used ({@link Event#NEW_SIGN_IN}).
     */
    public void tell(ForumUser user, Event event, Instant when, String detail) {
        if (!mail.available() || user.getEmail() == null || user.getEmail().isBlank()) {
            return;
        }
        Locale locale = settings.localeOf(user);
        String siteName = site.current().siteName();
        String closing = event == Event.NEW_SIGN_IN || event == Event.DATA_EXPORTED
                || event == Event.EMAIL_CHANGE_REQUESTED || event == Event.EMAIL_CHANGE_REQUESTED_BY_STAFF
                || event == Event.EMAIL_CHANGED
                ? messages.translate("Si no has sido tú, cambia tu contraseña ahora mismo, cierra las demás "
                        + "sesiones desde Ajustes y avisa al equipo.", locale)
                : messages.translate("Si no has pedido este cambio, cambia tu contraseña ahora mismo y avisa al "
                        + "equipo.", locale);
        String text = messages.translate("Hola {0},", locale, user.getUsername()) + "\n\n"
                + body(event, locale, siteName, when, detail) + "\n\n" + closing + "\n";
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
            case PASSWORD_RESET -> messages.translate("Contraseña restablecida en {0}", locale, siteName);
            case TOTP_ENABLED -> messages.translate("Verificación en dos pasos activada en {0}", locale, siteName);
            case TOTP_DISABLED -> messages.translate("Verificación en dos pasos desactivada en {0}", locale,
                    siteName);
            case DELETION_REQUESTED -> messages.translate("Baja de tu cuenta en {0} pedida", locale, siteName);
            case PASSKEY_ADDED -> messages.translate("Llave de acceso añadida en {0}", locale, siteName);
            case PASSKEY_REMOVED -> messages.translate("Llave de acceso retirada en {0}", locale, siteName);
            case NEW_SIGN_IN -> messages.translate("Nuevo inicio de sesión en {0}", locale, siteName);
            case DATA_EXPORTED -> messages.translate("Copia de tus datos descargada en {0}", locale, siteName);
            case EMAIL_CHANGE_REQUESTED, EMAIL_CHANGE_REQUESTED_BY_STAFF -> messages.translate(
                    "Cambio de correo pedido en {0}", locale, siteName);
            case EMAIL_CHANGED -> messages.translate("Correo de tu cuenta cambiado en {0}", locale, siteName);
        };
    }

    private String body(Event event, Locale locale, String siteName, Instant when, String detail) {
        return switch (event) {
            case PASSWORD_CHANGED -> messages.translate("La contraseña de tu cuenta en {0} acaba de cambiarse "
                    + "desde una sesión abierta y las demás sesiones se han cerrado.", locale, siteName);
            case PASSWORD_RESET -> messages.translate("La contraseña de tu cuenta en {0} acaba de restablecerse "
                    + "con el enlace que enviamos por correo y las sesiones abiertas se han cerrado.", locale,
                    siteName);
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
            case NEW_SIGN_IN -> messages.translate("Acaba de iniciarse sesión en tu cuenta en {0} desde una "
                    + "dirección que no habías usado antes ({1}), el {2} UTC.", locale, siteName,
                    detail == null ? "" : detail, when == null ? "" : MINUTE.format(when));
            case DATA_EXPORTED -> messages.translate("Acaba de descargarse una copia de todos tus datos en {0} "
                    + "(mensajes, conversaciones, diario de ánimo y ajustes) desde una sesión abierta, el {1} UTC.",
                    locale, siteName, when == null ? "" : MINUTE.format(when));
            case EMAIL_CHANGE_REQUESTED -> messages.translate("Acaba de pedirse, desde una sesión abierta y con tu "
                    + "contraseña, cambiar el correo de tu cuenta en {0} a {1}. Hasta que esa dirección abra su enlace "
                    + "esta sigue siendo la tuya.", locale, siteName, detail == null ? "" : detail);
            case EMAIL_CHANGE_REQUESTED_BY_STAFF -> messages.translate("La administración de {0} acaba de enviar a "
                    + "{1} el enlace para que tu cuenta pase a usar esa dirección, a petición tuya. Hasta que ese "
                    + "buzón lo abra, esta dirección sigue siendo la tuya.", locale, siteName,
                    detail == null ? "" : detail);
            case EMAIL_CHANGED -> messages.translate("El correo de tu cuenta en {0} acaba de cambiar a {1}: a partir "
                    + "de ahora los avisos y la recuperación de la contraseña van a esa dirección.", locale, siteName,
                    detail == null ? "" : detail);
        };
    }
}
