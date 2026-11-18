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
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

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
    private final TransactionTemplate expiryTransactions;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public BanService(BanRepository banRepository, AppealRepository appealRepository,
            UserIsolationRepository isolationRepository, UserRepository userRepository,
            ModerationService moderationService, NotificationService notificationService,
            PermissionService permissions, PlatformTransactionManager transactions) {
        this.banRepository = banRepository;
        this.appealRepository = appealRepository;
        this.isolationRepository = isolationRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
        this.permissions = permissions;
        this.expiryTransactions = new TransactionTemplate(transactions);
    }

    /**
     * Suspends a member for the chosen duration (null means permanent).
     */
    @Transactional
    public BanDto ban(String targetUsername, String moderatorUsername, String reason, Long durationSeconds) {
        validateDuration(durationSeconds);
        ForumUser target = requireManageable(targetUsername, moderatorUsername);
        if (activeBan(target.getId(), true) != null) {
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
        Ban ban = lockAndReadBan(banId);
        if (ban.getLiftedAt() != null) {
            throw new BadRequestException("Esa sanción ya estaba levantada.");
        }
        Instant now = Instant.now();
        if (!ban.isActive(now)) {
            throw new BadRequestException("Esa sanción ya ha expirado.");
        }
        return applyLift(ban, moderatorUsername, note, now);
    }

    /**
     * Accepting an appeal still records the decision after its particular ban
     * has ended. Only lift it if it is still in force; a newer sanction must
     * never be cleared by an appeal about an older one.
     *
     * @return whether this call lifted the appealed ban
     */
    @Transactional
    public boolean liftIfActiveForAppeal(long banId, String moderatorUsername, String note) {
        permissions.require(moderatorUsername, PermissionCatalog.BANS);
        Ban ban = lockAndReadBan(banId);
        Instant now = Instant.now();
        if (!ban.isActive(now)) {
            return false;
        }
        applyLift(ban, moderatorUsername, note, now);
        return true;
    }

    /** Lock the member before reading the sanction, which may have changed while waiting. */
    private Ban lockAndReadBan(long banId) {
        Long userId = banRepository.findUserIdByBanId(banId)
                .orElseThrow(() -> new NotFoundException("Sanción", banId));
        userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new NotFoundException("Sanción", banId));
        return banRepository.findById(banId)
                .orElseThrow(() -> new NotFoundException("Sanción", banId));
    }

    private BanDto applyLift(Ban ban, String moderatorUsername, String note, Instant now) {
        ForumUser moderator = requireUser(moderatorUsername);
        ban.setLiftedAt(now);
        ban.setLiftedBy(moderator);
        ban.setLiftNote(note);
        banRepository.save(ban);

        ForumUser target = ban.getUser();
        boolean stillSuspended = updateSuspendedState(ban, now);
        moderationService.log(moderatorUsername, ModAction.UNBAN, TARGET_USER, target.getUsername(), note);
        Notice notice = stillSuspended
                ? Notice.of("Una de tus sanciones ha sido levantada. Tu cuenta sigue suspendida por otra sanción.")
                : Notice.of("Tu suspensión ha sido levantada. Bienvenido de nuevo.");
        notificationService.notify(target, moderator, NotificationType.SANCTION_LIFTED, null, null, notice);
        return toDto(ban, now);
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
        return activeBan(userId, false);
    }

    private Ban activeBan(Long userId, boolean replacingExpired) {
        userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new NotFoundException("Usuario", userId));
        Ban ban = banRepository.findFirstByUserIdAndLiftedAtIsNullOrderByCreatedAtDescIdDesc(userId)
                .orElse(null);
        if (ban != null && !ban.isActive(Instant.now())) {
            expire(ban, replacingExpired);
            // A later, expired sanction must not hide an older one still in force.
            return banRepository.findActiveForUserExcept(userId, ban.getId(), Instant.now(), PageRequest.of(0, 1))
                    .stream().findFirst().orElse(null);
        }
        return ban;
    }

    /**
     * Records elapsed bans. The scheduler calls this without an outer transaction,
     * so each candidate gets a transaction and member lock, then is read again:
     * another action may have ended or replaced it since the identifiers were
     * collected. A caller with an existing transaction joins it as usual.
     */
    @Scheduled(fixedDelay = 60_000)
    public void sweepExpired() {
        for (Long id : banRepository.findExpiredIds(Instant.now())) {
            expiryTransactions.executeWithoutResult(status -> {
                Ban ban = lockAndReadBan(id);
                if (ban.getLiftedAt() == null && ban.getExpiresAt() != null && !ban.isActive(Instant.now())) {
                    expire(ban, false);
                }
            });
        }
    }

    /**
     * Lists bans for the staff console: {@code active} or full {@code history}.
     */
    @Transactional(readOnly = true)
    public PageResponse<BanDto> list(String filter, int page, int size) {
        Instant now = Instant.now();
        Page<BanDto> bans;
        if ("active".equalsIgnoreCase(filter)) {
            bans = banRepository.findActiveForConsole(now, Pagination.limited(page, size))
                    .map(ban -> toDto(ban, now));
        } else {
            bans = banRepository.findAllByOrderByCreatedAtDesc(Pagination.limited(page, size))
                    .map(ban -> toDto(ban, now));
        }
        return new PageResponse<>(bans.getContent(), bans.getNumber(), bans.getSize(),
                bans.getTotalElements(), bans.getTotalPages());
    }

    /**
     * Builds the sanction screen of a member inside one transaction: active
     * ban, its appeal and the profiles they are isolated from. The transaction
     * must allow writes because {@link #activeBan(Long)} may expire a ban.
     */
    @Transactional
    public SanctionViewDto sanctionViewFor(String username) {
        // This must be the first load of the member: a later lock would leave
        // a cached, stale account in the persistence context after waiting.
        ForumUser user = userRepository.findByUsernameForUpdate(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        Ban ban = activeBan(user.getId());
        if (ban == null) {
            return SanctionViewDto.clean();
        }
        Instant now = Instant.now();
        long remaining = remainingSeconds(now, ban.getExpiresAt());
        AppealDto appeal = appealRepository.findByBanId(ban.getId()).map(this::toAppealDto)
                .map(AppealDto::forTheMember).orElse(null);
        List<String> isolatedFrom = isolationRepository.findByUserUsernameOrderByCreatedAtDesc(user.getUsername())
                .stream().map(isolation -> isolation.getTarget().getUsername()).toList();
        // The sanction is the team's, not one person's (S-36, S-91): no issuer name for the sanctioned member.
        return new SanctionViewDto(true, ban.getReason(), null, ban.getCreatedAt(),
                ban.getExpiresAt(), remaining, appeal, isolatedFrom, ban.getId());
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

    private void expire(Ban ban, boolean replacingExpired) {
        Instant now = Instant.now();
        ban.setLiftedAt(now);
        ban.setLiftNote("Sanción expirada");
        banRepository.save(ban);
        ForumUser target = ban.getUser();
        boolean stillSuspended = updateSuspendedState(ban, now);
        moderationService.log(ban.getIssuedBy().getUsername(), ModAction.BAN_EXPIRED, TARGET_USER,
                target.getUsername(), "La sanción temporal llegó a su fin.");
        Notice notice = stillSuspended
                ? Notice.of("Una sanción temporal ha expirado. Tu cuenta sigue suspendida por otra sanción.")
                : replacingExpired
                    ? Notice.of("Una sanción temporal ha expirado y se ha aplicado una nueva sanción.")
                    : Notice.of("Tu sanción temporal ha expirado. Ya puedes participar de nuevo.");
        notificationService.notify(target, ban.getIssuedBy(), NotificationType.SANCTION_LIFTED, null, null, notice);
    }

    /** Recompute the account flag from the newest remaining active ban, not the one that just ended. */
    private boolean updateSuspendedState(Ban ended, Instant now) {
        ForumUser target = ended.getUser();
        List<Ban> remaining = banRepository.findActiveForUserExcept(target.getId(), ended.getId(), now,
                PageRequest.of(0, 1));
        target.setBanned(!remaining.isEmpty());
        target.setBanReason(remaining.isEmpty() ? null : remaining.get(0).getReason());
        userRepository.save(target);
        return !remaining.isEmpty();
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
        // Every transition of one member's sanctions must serialize on this row.
        ForumUser target = userRepository.findByUsernameForUpdate(targetUsername)
                .orElseThrow(() -> new NotFoundException("Usuario", targetUsername));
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

    /** A partial final second is still active; round up until the exact expiry instant. */
    static long remainingSeconds(Instant now, Instant expiresAt) {
        if (expiresAt == null) {
            return -1;
        }
        Duration duration = Duration.between(now, expiresAt);
        if (duration.isNegative() || duration.isZero()) {
            return 0;
        }
        return duration.getSeconds() + (duration.getNano() == 0 ? 0 : 1);
    }

    private BanDto toDto(Ban ban, Instant now) {
        long remaining = remainingSeconds(now, ban.getExpiresAt());
        if (ban.getExpiresAt() != null && ban.getLiftedAt() != null) {
            remaining = 0;
        }
        return new BanDto(ban.getId(), ban.getUser().getUsername(), ban.getIssuedBy().getUsername(),
                ban.getReason(), ban.getCreatedAt(), ban.getExpiresAt(), remaining, ban.getLiftedAt(),
                ban.getLiftedBy() == null ? null : ban.getLiftedBy().getUsername(), ban.getLiftNote(),
                UserMapper.avatarUrl(ban.getUser()));
    }
}
