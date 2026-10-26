package com.serenity.forum.auth;

import java.time.Instant;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.security.ClientIp;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserLoginIpRepository;
import org.springframework.stereotype.Service;

/**
 * Tells the owner when their account is opened from an address it had never
 * used (B-84). A stolen password —or a relayed code— is usually used from
 * somewhere else; the owner is the only one who knows whether that was them,
 * so the notice goes to them, in the bell and by mail, with what to do if it
 * was not. The first sign-in ever and sign-ins from a known address stay
 * silent; the known addresses are the login history the forum already keeps
 * for ninety days, so after that long away the next sign-in warns again.
 */
@Service
public class NewAddressAlert {

    private final UserLoginIpRepository loginIps;
    private final NotificationService notifications;
    private final AccountSecurityMailer securityMail;
    private final AuditService audit;

    public NewAddressAlert(UserLoginIpRepository loginIps, NotificationService notifications,
            AccountSecurityMailer securityMail, AuditService audit) {
        this.loginIps = loginIps;
        this.notifications = notifications;
        this.securityMail = securityMail;
        this.audit = audit;
    }

    /**
     * Called once every factor passed and before the address is stored, so
     * the comparison runs against the history as it was.
     *
     * @return whether the owner was warned
     */
    public boolean check(ForumUser user, String clientIp) {
        if (clientIp == null || clientIp.isBlank()) {
            return false;
        }
        String username = user.getUsername();
        if (!loginIps.existsByUsername(username) || loginIps.existsByUsernameAndIp(username, clientIp)) {
            return false;
        }
        notifications.notifyFromTheSystem(user, NotificationType.SECURITY, Notice.of(
                "Se ha iniciado sesión en tu cuenta desde una dirección nueva ({0}). Si no has sido tú, cambia la "
                        + "contraseña y cierra las demás sesiones desde Ajustes.", clientIp));
        securityMail.tell(user, AccountSecurityMailer.Event.NEW_SIGN_IN, Instant.now(), clientIp);
        // The trail is kept for good: it records the network, never the address (S-90).
        audit.record(username, "login_new_address",
                "Inicio de sesión desde una dirección no vista antes, en la red " + ClientIp.network(clientIp));
        return true;
    }
}
