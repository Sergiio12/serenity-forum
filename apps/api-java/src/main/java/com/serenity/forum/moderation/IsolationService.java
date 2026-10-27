package com.serenity.forum.moderation;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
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
 * Profile isolation: staff members can prevent one member from interacting
 * with specific profiles (reactions, wall posts, conversations) without a
 * full suspension.
 */
@Service
public class IsolationService {

    private final UserIsolationRepository isolationRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final NotificationService notificationService;

    public IsolationService(UserIsolationRepository isolationRepository, UserRepository userRepository,
            ModerationService moderationService, NotificationService notificationService) {
        this.isolationRepository = isolationRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
    }

    /**
     * True when the actor is isolated from the content owner.
     */
    @Transactional(readOnly = true)
    public boolean blocks(ForumUser actor, ForumUser contentOwner) {
        if (actor == null || contentOwner == null || actor.getId().equals(contentOwner.getId())) {
            return false;
        }
        return isolationRepository.existsByUserIdAndTargetId(actor.getId(), contentOwner.getId());
    }

    /**
     * Isolates a member from interacting with the target profile.
     */
    @Transactional
    public IsolationDto isolate(String username, String moderatorUsername, String targetUsername, String reason) {
        if (username.equals(targetUsername)) {
            throw new BadRequestException("No tiene sentido aislar a un miembro de su propio perfil.");
        }
        ForumUser user = requireUser(username);
        ForumUser target = requireUser(targetUsername);
        ForumUser moderator = requireUser(moderatorUsername);
        if (isolationRepository.existsByUserIdAndTargetId(user.getId(), target.getId())) {
            throw new ConflictException("{0} ya está aislado de {1}.", user.getUsername(), target.getUsername());
        }
        UserIsolation isolation = new UserIsolation();
        isolation.setUser(user);
        isolation.setTarget(target);
        isolation.setReason(reason);
        isolation.setIssuedBy(moderator);
        isolationRepository.save(isolation);
        moderationService.log(moderatorUsername, ModAction.ISOLATE, "USUARIO", user.getUsername(),
                "Aislado de " + target.getUsername() + " · " + nullToBlank(reason));
        notificationService.notify(user, moderator, NotificationType.SANCTION, null, null,
                Notice.of("Ya no puedes interactuar con {0}. Motivo: {1}", target.getUsername(), nullToBlank(reason)));
        return toDto(isolation);
    }

    /**
     * Removes an isolation pair.
     */
    @Transactional
    public void lift(String username, String moderatorUsername, String targetUsername) {
        requireUser(username);
        requireUser(targetUsername);
        if (!isolationRepository.existsByUserUsernameAndTargetUsername(username, targetUsername)) {
            throw NotFoundException.of("Aislamiento entre {0} y {1}", username, targetUsername);
        }
        isolationRepository.deleteByUserIdAndTargetId(
                userRepository.findByUsername(username).orElseThrow().getId(),
                userRepository.findByUsername(targetUsername).orElseThrow().getId());
        moderationService.log(moderatorUsername, ModAction.UNISOLATE, "USUARIO", username,
                "Ya no está aislado de " + targetUsername);
    }

    /**
     * Lists the isolations of one member, for the staff console.
     */
    @Transactional(readOnly = true)
    public List<IsolationDto> listFor(String username) {
        requireUser(username);
        return isolationRepository.findByUserUsernameOrderByCreatedAtDesc(username)
                .stream().map(this::toDto).toList();
    }

    /**
     * Lists every isolation, for the dashboard tab.
     */
    @Transactional(readOnly = true)
    public List<IsolationDto> listAll() {
        return isolationRepository.findByOrderByCreatedAtDescIdDesc(Pagination.staffList()).stream()
                .map(this::toDto).toList();
    }

    /**
     * Usernames the member is isolated from, for their sanction screen.
     */
    @Transactional(readOnly = true)
    public List<String> isolatedFrom(String username) {
        return isolationRepository.findByUserUsernameOrderByCreatedAtDesc(username).stream()
                .map(isolation -> isolation.getTarget().getUsername())
                .toList();
    }

    /**
     * Counts all isolation pairs, for the dashboard.
     */
    @Transactional(readOnly = true)
    public long count() {
        return isolationRepository.count();
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private String nullToBlank(String text) {
        return text == null ? "" : text;
    }

    private IsolationDto toDto(UserIsolation isolation) {
        return new IsolationDto(isolation.getId(), isolation.getUser().getUsername(),
                isolation.getTarget().getUsername(), isolation.getReason(),
                isolation.getIssuedBy().getUsername(), isolation.getCreatedAt(),
                UserMapper.avatarUrl(isolation.getUser()));
    }
}
