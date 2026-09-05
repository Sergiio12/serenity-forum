package com.serenity.forum.moderation;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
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

    public UserAdminService(UserRepository userRepository, ModerationService moderationService,
            UserMapper userMapper, NotificationService notificationService,
            ModerationLogRepository moderationLogRepository) {
        this.userRepository = userRepository;
        this.moderationLogRepository = moderationLogRepository;
        this.moderationService = moderationService;
        this.userMapper = userMapper;
        this.notificationService = notificationService;
    }

    /**
     * Suspends an account, blocking login and any content creation.
     */
    @Transactional
    public void ban(String targetUsername, String moderatorUsername, String reason) {
        ForumUser target = requireManageable(targetUsername, moderatorUsername);
        if (target.isBanned()) {
            throw new BadRequestException(target.getUsername() + " ya está suspendido.");
        }
        target.setBanned(true);
        target.setBanReason(reason);
        moderationService.log(moderatorUsername, ModAction.BAN, TARGET_USER, target.getUsername(), reason);
        notificationService.notify(target, requireUser(moderatorUsername),
                NotificationType.SANCTION, null, null,
                "Tu cuenta ha sido suspendida. Motivo: " + reason);
    }

    /**
     * Lifts a suspension.
     */
    @Transactional
    public void unban(String targetUsername, String moderatorUsername) {
        ForumUser target = requireManageable(targetUsername, moderatorUsername);
        if (!target.isBanned()) {
            throw new BadRequestException(target.getUsername() + " no está suspendido.");
        }
        target.setBanned(false);
        target.setBanReason(null);
        moderationService.log(moderatorUsername, ModAction.UNBAN, TARGET_USER, target.getUsername(), null);
        notificationService.notify(target, requireUser(moderatorUsername),
                NotificationType.SANCTION_LIFTED, null, null, "Tu suspensión ha sido levantada. Bienvenido de nuevo.");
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

    private ForumUser requireManageable(String targetUsername, String moderatorUsername) {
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
