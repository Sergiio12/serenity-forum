package com.serenity.forum.moderation;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Suspension use cases: timed or permanent bans, lifting, the automatic
 * expiry sweep and the history shown in the staff console.
 *
 * <p>Hierarchy rules apply: staff may sanction regular members, only
 * administrators may sanction staff members, and nobody sanctions themselves.</p>
 */
@Service
public class BanService {

    private static final String TARGET_USER = "USUARIO";
    private static final long MAX_DURATION_SECONDS = 31_536_000L;

    private final BanRepository banRepository;
    private final AppealRepository appealRepository;
    private final UserIsolationRepository isolationRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final NotificationService notificationService;
    private final PermissionService permissions;

    public BanService(BanRepository banRepository, AppealRepository appealRepository,
            UserIsolationRepository isolationRepository, UserRepository userRepository,
            ModerationService moderationService, NotificationService notificationService,
            PermissionService permissions) {
        this.banRepository = banRepository;
        this.appealRepository = appealRepository;
        this.isolationRepository = isolationRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
        this.permissions = permissions;
    }

    /**
     * Suspends a member for the chosen duration (null means permanent).
     */
    @Transactional
    public BanDto ban(String targetUsername, String moderatorUsername, String reason, Long durationSeconds) {
        validateDuration(durationSeconds);
        ForumUser target = requireManageable(targetUsername, moderatorUsername);
        if (activeBan(target.getId()) != null) {
            throw new ConflictException("{0} ya está suspendido.", target.getUsername());
        }
        ForumUser moderator = requireUser(moderatorUsername);
        Instant now = Instant.now();
        Ban ban = new Ban();
        ban.setUser(target);
        ban.setIssuedBy(moderator);
        ban.setReason(reason);
        ban.setExpiresAt(durationSeconds == null ? null : now.plus(Duration.ofSeconds(durationSeconds)));
        banRepository.save(ban);

        target.setBanned(true);
        target.setBanReason(reason);
        userRepository.save(target);

        moderationService.log(moderatorUsername, ModAction.BAN, TARGET_USER, target.getUsername(),
                describe(durationSeconds) + " · " + reason);
        notificationService.notify(target, moderator, NotificationType.SANCTION, null, null,
                Notice.of("Tu cuenta ha sido suspendida ({0}). Motivo: {1}", describe(durationSeconds), reason));
        return toDto(ban, now);
    }

    /**
     * Lifts one specific ban, keeping it in the history.
     */
    @Transactional
    public BanDto lift(long banId, String moderatorUsername, String note) {
        // The third door out of a suspension —by identifier, the one an accepted
        // appeal uses— asks the same question the other two do.
        permissions.require(moderatorUsername, PermissionCatalog.BANS);
        Ban ban = banRepository.findById(banId)
                .orElseThrow(() -> new NotFoundException("Sanción", banId));
        if (ban.getLiftedAt() != null) {
            throw new BadRequestException("Esa sanción ya estaba levantada.");
        }
        ForumUser moderator = requireUser(moderatorUsername);
        ban.setLiftedAt(Instant.now());
        ban.setLiftedBy(moderator);
        ban.setLiftNote(note);
        banRepository.save(ban);

        ForumUser target = ban.getUser();
        target.setBanned(false);
        target.setBanReason(null);
        userRepository.save(target);

        moderationService.log(moderatorUsername, ModAction.UNBAN, TARGET_USER, target.getUsername(), note);
        notificationService.notify(target, moderator, NotificationType.SANCTION_LIFTED, null, null,
                Notice.of("Tu suspensión ha sido levantada. Bienvenido de nuevo."));
        return toDto(ban, Instant.now());
    }

    /**
     * Lifts the active ban of a member, if any. Backs the legacy unban endpoint.
     */
    @Transactional
    public BanDto liftActive(String targetUsername, String moderatorUsername, String note) {
        ForumUser target = requireManageable(targetUsername, moderatorUsername);
        Ban ban = activeBan(target.getId());
        if (ban == null) {
            throw new BadRequestException("{0} no está suspendido.", target.getUsername());
        }
        return lift(ban.getId(), moderatorUsername, note);
    }

    /**
     * Active ban of a member, lazily expiring it if the clock already passed.
     */
    @Transactional
    public Ban activeBan(Long userId) {
        Ban ban = banRepository.findFirstByUserIdAndLiftedAtIsNullOrderByCreatedAtDescIdDesc(userId)
                .orElse(null);
        if (ban != null && !ban.isActive(Instant.now())) {
            expire(ban);
            return null;
        }
        return ban;
    }

    /**
     * Automatically lifts bans whose time ran out, notifying the members.
     */
    @Scheduled(fixedDelay = 60_000)
    @Transactional
    public void sweepExpired() {
        for (Ban ban : banRepository.findByLiftedAtIsNull()) {
            if (!ban.isActive(Instant.now())) {
                expire(ban);
            }
        }
    }

    /**
     * Lists bans for the staff console: {@code active} or full {@code history}.
     */
    @Transactional(readOnly = true)
    public PageResponse<BanDto> list(String filter, int page, int size) {
        Page<BanDto> bans;
        if ("active".equalsIgnoreCase(filter)) {
            bans = banRepository.findByLiftedAtIsNullOrderByCreatedAtDesc(Pagination.limited(page, size))
                    .map(ban -> toDto(ban, Instant.now()));
        } else {
            bans = banRepository.findAllByOrderByCreatedAtDesc(Pagination.limited(page, size))
                    .map(ban -> toDto(ban, Instant.now()));
        }
        return new PageResponse<>(bans.getContent(), bans.getNumber(), bans.getSize(),
                bans.getTotalElements(), bans.getTotalPages());
    }

    /**
     * Builds the sanction screen of a member inside one transaction: active
     * ban, its appeal and the profiles they are isolated from.
     */
    @Transactional(readOnly = true)
    public SanctionViewDto sanctionViewFor(String username) {
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new com.serenity.forum.common.NotFoundException("Usuario", username));
        Ban ban = activeBan(user.getId());
        if (ban == null) {
            return SanctionViewDto.clean();
        }
        Instant now = Instant.now();
        long remaining = ban.getExpiresAt() == null ? -1
                : Math.max(0, Duration.between(now, ban.getExpiresAt()).getSeconds());
        AppealDto appeal = appealRepository.findByBanId(ban.getId()).map(this::toAppealDto)
                .map(AppealDto::forTheMember).orElse(null);
        List<String> isolatedFrom = isolationRepository.findByUserUsernameOrderByCreatedAtDesc(user.getUsername())
                .stream().map(isolation -> isolation.getTarget().getUsername()).toList();
        // The sanction is the team's, not one person's (S-36, S-91): no issuer name for the sanctioned member.
        return new SanctionViewDto(true, ban.getReason(), null, ban.getCreatedAt(),
                ban.getExpiresAt(), remaining, appeal, isolatedFrom);
    }

    private AppealDto toAppealDto(Appeal appeal) {
        Ban ban = appeal.getBan();
        return new AppealDto(appeal.getId(), appeal.getUser().getUsername(), ban.getId(), appeal.getMessage(),
                appeal.getStatus().name(), appeal.getAssignedTo() == null ? null
                        : appeal.getAssignedTo().getUsername(),
                appeal.getResolutionNote(), appeal.getCreatedAt(), appeal.getResolvedAt(), ban.getReason(),
                ban.getCreatedAt(), ban.getExpiresAt());
    }

    /**
     * Counts the bans that are still in force, for the dashboard.
     */
    @Transactional(readOnly = true)
    public long countActive() {
        return banRepository.countActive(Instant.now());
    }

    private void expire(Ban ban) {
        Instant now = Instant.now();
        ban.setLiftedAt(now);
        ban.setLiftNote("Sanción expirada");
        banRepository.save(ban);
        ForumUser target = ban.getUser();
        target.setBanned(false);
        target.setBanReason(null);
        userRepository.save(target);
        moderationService.log(ban.getIssuedBy().getUsername(), ModAction.BAN_EXPIRED, TARGET_USER,
                target.getUsername(), "La sanción temporal llegó a su fin.");
        notificationService.notify(target, ban.getIssuedBy(), NotificationType.SANCTION_LIFTED, null, null,
                Notice.of("Tu sanción temporal ha expirado. Ya puedes participar de nuevo."));
    }

    private void validateDuration(Long durationSeconds) {
        if (durationSeconds != null && (durationSeconds < 1 || durationSeconds > MAX_DURATION_SECONDS)) {
            throw new BadRequestException("La duración debe estar entre 1 segundo y 365 días.");
        }
    }

    /**
     * May this moderator sanction, and may they sanction this member. The
     * permission belongs to the gate and not only to the endpoint that happens to
     * call it: an internal caller —an accepted appeal, a scheduled lift— inherits
     * the same question instead of having to remember it.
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

    /** «permanente» (a word, translated with the notice) or a compact «3d 2h» that needs none. */
    private Object describe(Long durationSeconds) {
        if (durationSeconds == null) {
            return MessageKey.of("permanente");
        }
        long days = durationSeconds / 86_400;
        long hours = durationSeconds % 86_400 / 3_600;
        long minutes = durationSeconds % 3_600 / 60;
        long seconds = durationSeconds % 60;
        StringBuilder text = new StringBuilder();
        if (days > 0) {
            text.append(days).append("d ");
        }
        if (hours > 0) {
            text.append(hours).append("h ");
        }
        if (minutes > 0) {
            text.append(minutes).append("m ");
        }
        if (seconds > 0 || text.length() == 0) {
            text.append(seconds).append("s");
        }
        return text.toString().trim();
    }

    private BanDto toDto(Ban ban, Instant now) {
        long remaining = -1;
        if (ban.getExpiresAt() != null) {
            remaining = Math.max(0, Duration.between(now, ban.getExpiresAt()).getSeconds());
            if (ban.getLiftedAt() != null && ban.getLiftedAt().isBefore(ban.getExpiresAt())) {
                remaining = 0;
            }
        }
        return new BanDto(ban.getId(), ban.getUser().getUsername(), ban.getIssuedBy().getUsername(),
                ban.getReason(), ban.getCreatedAt(), ban.getExpiresAt(), remaining, ban.getLiftedAt(),
                ban.getLiftedBy() == null ? null : ban.getLiftedBy().getUsername(), ban.getLiftNote(),
                UserMapper.avatarUrl(ban.getUser()));
    }
}
