package com.serenity.forum.export;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.auth.AccountSecurityMailer;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import org.springframework.stereotype.Component;

import java.time.Instant;

/**
 * What the forum tells the owner when a copy of their data leaves the
 * server (S-57). The archive holds everything a stolen session could want
 * —private messages, the mood diary, the contact address—, so besides the
 * trail the owner hears about it in the bell and, with a sender, by mail,
 * with what to do if it was not them. Three downloads a day at most, so the
 * notice never becomes noise.
 */
@Component
public class ExportNotice {

    private final NotificationService notifications;
    private final AccountSecurityMailer securityMail;
    private final AuditService audit;

    public ExportNotice(NotificationService notifications, AccountSecurityMailer securityMail, AuditService audit) {
        this.notifications = notifications;
        this.securityMail = securityMail;
        this.audit = audit;
    }

    /** Records the download and warns its owner; never fails the export. */
    public void tell(ForumUser member) {
        audit.record(member.getUsername(), "data_exported", "Exportación de datos propios descargada");
        notifications.notifyFromTheSystem(member, NotificationType.SECURITY, Notice.of(
                "Se ha descargado una copia de todos tus datos. Si no has sido tú, cambia la contraseña y cierra las "
                        + "demás sesiones desde Ajustes."));
        securityMail.tell(member, AccountSecurityMailer.Event.DATA_EXPORTED, Instant.now());
    }
}
