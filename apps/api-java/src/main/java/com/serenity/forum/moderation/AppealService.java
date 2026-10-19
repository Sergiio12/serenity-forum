package com.serenity.forum.moderation;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Appeal use cases: a sanctioned member files one appeal per ban, it is
 * routed to the moderator who issued the sanction, and that moderator (or an
 * administrator) resolves it; accepting lifts the ban.
 */
@Service
public class AppealService {

    private final AppealRepository appealRepository;
    private final BanRepository banRepository;
    private final BanService banService;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final NotificationService notificationService;

    public AppealService(AppealRepository appealRepository, BanRepository banRepository, BanService banService,
            UserRepository userRepository, ModerationService moderationService,
            NotificationService notificationService) {
        this.appealRepository = appealRepository;
        this.banRepository = banRepository;
        this.banService = banService;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
    }

    /**
     * Files the appeal of the logged member against their active ban.
     */
    @Transactional
    public AppealDto create(String username, String message) {
        ForumUser user = requireUser(username);
        Ban ban = banService.activeBan(user.getId());
        if (ban == null) {
            throw new BadRequestException("No tienes una sanción activa que apelar.");
        }
        if (appealRepository.existsByBanId(ban.getId())) {
            throw new BadRequestException("Ya presentaste una apelación por esta sanción.");
        }
        ForumUser issuer = ban.getIssuedBy();
        Appeal appeal = new Appeal();
        appeal.setBan(ban);
        appeal.setUser(user);
        appeal.setMessage(message);
        appeal.setAssignedTo(issuer);
        appealRepository.save(appeal);
        notificationService.notify(issuer, user, NotificationType.APPEAL_FILED, null, null,
                Notice.of("{0} ha apelado su sanción. Revísala en el panel de apelaciones.", user.getUsername()));
        return toDto(appeal);
    }

    /**
     * Lists appeals for the staff console, optionally by status.
     */
    @Transactional(readOnly = true)
    public PageResponse<AppealDto> list(String status, int page, int size) {
        Page<Appeal> appeals;
        if (status == null || status.isBlank()) {
            appeals = appealRepository.findAllByOrderByCreatedAtDesc(Pagination.limited(page, size));
        } else {
            appeals = appealRepository.findByStatusOrderByCreatedAtDesc(parseStatus(status),
                    Pagination.limited(page, size));
        }
        return new PageResponse<>(appeals.map(this::toDto).getContent(), appeals.getNumber(), appeals.getSize(),
                appeals.getTotalElements(), appeals.getTotalPages());
    }

    /**
     * Assigns an appeal to a staff member (defaults to the acting moderator).
     */
    @Transactional
    public AppealDto assign(long appealId, String moderatorUsername, String assigneeUsername) {
        Appeal appeal = requireAppeal(appealId);
        if (appeal.getStatus() != AppealStatus.PENDING) {
            throw new BadRequestException("Esa apelación ya fue resuelta.");
        }
        ForumUser assignee = assigneeUsername == null || assigneeUsername.isBlank()
                ? requireUser(moderatorUsername)
                : requireStaff(assigneeUsername);
        appeal.setAssignedTo(assignee);
        appealRepository.save(appeal);
        notificationService.notify(assignee, requireUser(moderatorUsername), NotificationType.APPEAL_FILED,
                null, null, Notice.of("Se te ha asignado la apelación de {0}.", appeal.getUser().getUsername()));
        moderationService.log(moderatorUsername, ModAction.APPEAL_ASSIGN, "APELACION",
                "Apelación #" + appealId, "Asignada a " + assignee.getUsername());
        return toDto(appeal);
    }

    /**
     * Resolves an appeal. Only the assigned moderator or an administrator may
     * resolve it; accepting lifts the underlying ban.
     */
    @Transactional
    public AppealDto resolve(long appealId, String moderatorUsername, boolean accept, String note) {
        Appeal appeal = requireAppeal(appealId);
        ForumUser moderator = requireUser(moderatorUsername);
        if (!moderator.isAdmin() && (appeal.getAssignedTo() == null
                || !appeal.getAssignedTo().getUsername().equals(moderatorUsername))) {
            throw new ForbiddenException("Solo el moderador asignado o un administrador puede resolverla.");
        }
        if (appeal.getStatus() != AppealStatus.PENDING) {
            throw new BadRequestException("Esa apelación ya fue resuelta.");
        }
        appeal.setStatus(accept ? AppealStatus.ACCEPTED : AppealStatus.REJECTED);
        appeal.setResolutionNote(note);
        appeal.setResolvedAt(Instant.now());
        appealRepository.save(appeal);
        if (accept) {
            banService.lift(appeal.getBan().getId(), moderatorUsername, "Apelación aceptada: "
                    + (note == null ? "" : note));
        }
        notificationService.notify(appeal.getUser(), moderator, NotificationType.APPEAL_RESOLVED, null, null,
                accept ? Notice.of("Tu apelación ha sido ACEPTADA. Tu sanción quedó levantada.")
                        : Notice.of("Tu apelación ha sido rechazada. Revisa las normas de la comunidad."));
        moderationService.log(moderatorUsername, ModAction.APPEAL_RESOLVE, "APELACION",
                "Apelación #" + appealId, (accept ? "Aceptada" : "Rechazada") + " · " + nullToBlank(note));
        return toDto(appeal);
    }

    /**
     * Counts pending appeals, for the dashboard.
     */
    @Transactional(readOnly = true)
    public long countPending() {
        return appealRepository.countByStatus(AppealStatus.PENDING);
    }

    /**
     * The appeal of a member's active ban, if any, for the sanction screen.
     */
    @Transactional(readOnly = true)
    public AppealDto forBan(long banId) {
        return appealRepository.findByBanId(banId).map(this::toDto).orElse(null);
    }

    private Appeal requireAppeal(long appealId) {
        return appealRepository.findById(appealId)
                .orElseThrow(() -> new NotFoundException("Apelación", appealId));
    }

    private ForumUser requireStaff(String username) {
        ForumUser user = requireUser(username);
        if (!user.isStaff()) {
            throw new BadRequestException("{0} no es parte del equipo de moderación.", username);
        }
        return user;
    }

    private AppealStatus parseStatus(String status) {
        try {
            return AppealStatus.valueOf(status);
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException("Estado de apelación desconocido: {0}", status);
        }
    }

    private String nullToBlank(String text) {
        return text == null ? "" : text;
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private AppealDto toDto(Appeal appeal) {
        Ban ban = appeal.getBan();
        return new AppealDto(appeal.getId(), appeal.getUser().getUsername(), ban.getId(), appeal.getMessage(),
                appeal.getStatus().name(), appeal.getAssignedTo() == null ? null
                        : appeal.getAssignedTo().getUsername(),
                appeal.getResolutionNote(), appeal.getCreatedAt(), appeal.getResolvedAt(), ban.getReason(),
                ban.getCreatedAt(), ban.getExpiresAt());
    }
}
