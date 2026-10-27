package com.serenity.forum.moderation;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Formal warnings with escalation points: the middle ground between a talk
 * and a ban, mirroring the XenForo warning system.
 */
@Service
public class WarningService {

    private static final int DEFAULT_POINTS = 2;

    private final UserWarningRepository warningRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final NotificationService notificationService;

    public WarningService(UserWarningRepository warningRepository, UserRepository userRepository,
            ModerationService moderationService, NotificationService notificationService) {
        this.warningRepository = warningRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
    }

    /**
     * Issues a warning to a member and notifies them.
     */
    @Transactional
    public WarningDto warn(String username, String moderatorUsername, WarnRequest request) {
        if (username.equals(moderatorUsername)) {
            throw new ForbiddenException("No puedes avisarte a ti mismo.");
        }
        ForumUser user = requireUser(username);
        ForumUser moderator = requireUser(moderatorUsername);
        UserWarning warning = new UserWarning();
        warning.setUser(user);
        warning.setIssuedBy(moderator);
        warning.setReason(request.reason());
        warning.setPoints(request.points() == null ? DEFAULT_POINTS : request.points());
        warningRepository.save(warning);
        moderationService.log(moderatorUsername, ModAction.WARN, "USUARIO", user.getUsername(),
                warning.getPoints() + " pts · " + request.reason());
        notificationService.notify(user, moderator, NotificationType.WARNING, null, null,
                Notice.of("Has recibido un aviso ({0} pts): {1}", warning.getPoints(), request.reason()));
        return toDto(warning);
    }

    /**
     * Lists the warnings of one member, for their profile (staff only).
     */
    @Transactional(readOnly = true)
    public List<WarningDto> listFor(String username) {
        requireUser(username);
        return warningRepository.findByUserUsernameOrderByCreatedAtDesc(username)
                .stream().map(this::toDto).toList();
    }

    /**
     * Lists every recent warning, for the moderation console.
     */
    @Transactional(readOnly = true)
    public List<WarningDto> listAll() {
        return warningRepository.findLatest(Pagination.staffList()).stream().map(this::toDto).toList();
    }

    /**
     * Counts the warnings of a member.
     */
    @Transactional(readOnly = true)
    public long countFor(String username) {
        return warningRepository.countByUserUsername(username);
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private WarningDto toDto(UserWarning warning) {
        return new WarningDto(warning.getId(), warning.getUser().getUsername(),
                warning.getIssuedBy().getUsername(), warning.getReason(), warning.getPoints(),
                warning.getCreatedAt(), UserMapper.avatarUrl(warning.getUser()));
    }
}
