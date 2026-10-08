package com.serenity.forum.moderation;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.safety.SafetySignalService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.SelfDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Member administration: suspensions, silences and role changes with hierarchy checks.
 *
 * <p>Staff may sanction regular members; only administrators may sanction other staff
 * members or change roles. Nobody can sanction themselves.</p>
 */
@Service
public class UserAdminService {

    private static final String TARGET_USER = "USUARIO";

    private final UserRepository userRepository;
    private final ModerationLogRepository moderationLogRepository;
    private final ModerationService moderationService;
    private final UserMapper userMapper;
    private final NotificationService notificationService;
    private final com.serenity.forum.access.AuditService audit;
    private final PermissionService permissions;
    private final SafetySignalService safety;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public UserAdminService(UserRepository userRepository, ModerationService moderationService,
            UserMapper userMapper, NotificationService notificationService,
            ModerationLogRepository moderationLogRepository,
            com.serenity.forum.access.AuditService audit, PermissionService permissions,
            SafetySignalService safety) {
        this.safety = safety;
        this.userRepository = userRepository;
        this.moderationLogRepository = moderationLogRepository;
        this.moderationService = moderationService;
        this.userMapper = userMapper;
        this.notificationService = notificationService;
        this.audit = audit;
        this.permissions = permissions;
    }

    /**
     * Silences an account for the given number of hours.
     */
    @Transactional
    public void mute(String targetUsername, String moderatorUsername, int hours, String reason) {
        ForumUser target = requireManageable(targetUsername, moderatorUsername);
        target.setMutedUntil(Instant.now().plus(Duration.ofHours(hours)));
        target.setMutedReason(reason);
        moderationService.log(moderatorUsername, ModAction.MUTE, TARGET_USER, target.getUsername(),
                hours + " h. " + nullToBlank(reason));
        notificationService.notify(target, requireUser(moderatorUsername),
                NotificationType.SANCTION, null, null,
                "Has sido silenciado durante " + hours + " h. Motivo: " + nullToBlank(reason));
    }

    /**
     * Lifts an active silence.
     */
    @Transactional
    public void unmute(String targetUsername, String moderatorUsername) {
        ForumUser target = requireManageable(targetUsername, moderatorUsername);
        if (target.getMutedUntil() == null) {
            throw new BadRequestException(target.getUsername() + " no está silenciado.");
        }
        target.setMutedUntil(null);
        target.setMutedReason(null);
        moderationService.log(moderatorUsername, ModAction.UNMUTE, TARGET_USER, target.getUsername(), null);
        notificationService.notify(target, requireUser(moderatorUsername),
                NotificationType.SANCTION_LIFTED, null, null, "Tu silencio ha sido levantado.");
    }

    /**
     * Deletes a member account. Administrator only; administration accounts
     * themselves can never be deleted. The account is tombstoned: it cannot
     * log in, disappears from every listing and its profile returns 404,
     * while its posts keep the public thread history. Reserved usernames
     * cannot be re-registered.
     */
    @Transactional
    public void deleteAccount(String targetUsername, String adminUsername) {
        ForumUser admin = requireUser(adminUsername);
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede eliminar cuentas.");
        }
        ForumUser target = userRepository.findByUsernameIncludingDeleted(targetUsername)
                .orElseThrow(() -> new NotFoundException("Usuario", targetUsername));
        if (target.isStaff()) {
            throw new BadRequestException(
                    "Las cuentas del equipo de administración no se pueden eliminar.");
        }
        if (target.isDeleted()) {
            throw new BadRequestException("Esa cuenta ya fue eliminada.");
        }
        // markDeleted stamps the three columns at once: until now the account kept
        // the instant it left but not who sent it away.
        target.markDeleted(admin.getId());
        target.setBio(null);
        target.setLocation(null);
        target.setSignature(null);
        target.setBirthDate(null);
        userRepository.save(target);
        safety.eraseAllOf(target);
        moderationService.log(adminUsername, ModAction.DELETE_ACCOUNT, TARGET_USER, target.getUsername(),
                "Cuenta eliminada por la administración");
        audit.record(adminUsername, "record_deleted", "Cuenta " + target.getId() + " eliminada");
    }

    /**
     * Changes the role of a member. Administrator only.
     */
    @Transactional
    public SelfDto changeRole(String targetUsername, String adminUsername, Role role) {
        ForumUser admin = requireUser(adminUsername);
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede cambiar roles.");
        }
        ForumUser target = requireManageable(targetUsername, adminUsername);
        target.setRole(role);
        moderationService.log(adminUsername, ModAction.CHANGE_ROLE, TARGET_USER, target.getUsername(), role.name());
        notificationService.notify(target, admin, NotificationType.ROLE_CHANGE, null, null,
                "Tu rol ahora es " + role.name() + ".");
        return userMapper.toSelf(target);
    }

    /**
     * Lists the moderation log entries about one member, newest first.
     */
    @Transactional(readOnly = true)
    public List<LogEntryDto> history(String targetUsername) {
        requireUser(targetUsername);
        List<ModerationLog> entries = moderationLogRepository
                .findTop20ByTargetTypeIgnoreCaseAndTargetLabelIgnoreCaseOrderByCreatedAtDescIdDesc(
                        TARGET_USER, targetUsername);
        return entries.stream().map(moderationService::toLogDto).toList();
    }

    /**
     * The gate every sanction of this service goes through, and it asks two
     * separate questions: may this moderator sanction at all, and may they
     * sanction *this* member. The second one used to be the only one here, on the
     * assumption that the endpoint had already asked the first —an assumption the
     * silence and its lift did not honour, so any signed-in member could mute any
     * other member. The permission is checked before the target is even loaded, so
     * an unauthorized caller learns nothing about the account they pointed at.
     */
    private ForumUser requireManageable(String targetUsername, String moderatorUsername) {
        permissions.require(moderatorUsername, PermissionCatalog.BANS);
        if (targetUsername.equals(moderatorUsername)) {
            throw new BadRequestException("No puedes aplicar acciones de moderación sobre ti mismo.");
        }
        ForumUser moderator = requireUser(moderatorUsername);
        ForumUser target = requireUser(targetUsername);
        if (target.isStaff() && !moderator.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede moderar a miembros del equipo.");
        }
        return target;
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private String nullToBlank(String text) {
        return text == null ? "" : text;
    }
}
