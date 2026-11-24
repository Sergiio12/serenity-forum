package com.serenity.forum.moderation;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.FormatUtils;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.post.PostVisibility;
import com.serenity.forum.profilepost.ProfilePost;
import com.serenity.forum.profilepost.WallStores;
import com.serenity.forum.safety.SafetySignalService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Report queue use cases: filing complaints and reviewing them as staff.
 */
@Service
public class ModerationService {

    /** Report category of a member worried about the author rather than the content. */
    public static final String CATEGORY_CONCERN = "CONCERN";

    private static final String TARGET_REPORT = "DENUNCIA";
    /**
     * Same target type the sanctions use, so the notes about a member show up
     * in the member's history ({@code /moderation/users/{username}/history}
     * looks entries up by type and label). They were logged as "MIEMBRO" and
     * never appeared there.
     */
    private static final String TARGET_USER = "USUARIO";

    /** Characters of the reported content shown inline in the queue. */
    private static final int EXCERPT_LENGTH = 320;

    private final ReportRepository reportRepository;
    private final ModerationLogRepository logRepository;
    private final MemberNoteRepository noteRepository;
    private final PostRepository postRepository;
    private final ForumThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final ModerationCounters counters;
    private final WallStores wallStores;
    private final com.serenity.forum.access.AuditService audit;
    private final SafetySignalService safety;

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public ModerationService(ReportRepository reportRepository, ModerationLogRepository logRepository,
            MemberNoteRepository noteRepository,
            PostRepository postRepository, ForumThreadRepository threadRepository, UserRepository userRepository,
            NotificationService notificationService, ModerationCounters counters, WallStores wallStores,
            com.serenity.forum.access.AuditService audit, SafetySignalService safety) {
        this.safety = safety;
        this.reportRepository = reportRepository;
        this.logRepository = logRepository;
        this.noteRepository = noteRepository;
        this.postRepository = postRepository;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.counters = counters;
        this.wallStores = wallStores;
        this.audit = audit;
    }

    /**
     * Files a new complaint about a message, refusing duplicates while one is open.
     */
    @Transactional
    public ReportDto create(String reporterUsername, CreateReportRequest request) {
        boolean wallReport = request.profilePostId() != null;
        if (wallReport == (request.postId() != null)) {
            throw new BadRequestException("Indica exactamente un contenido en la denuncia.");
        }
        ForumUser reporter = requireUser(reporterUsername);
        Report report = new Report();
        report.setReporter(reporter);
        report.setReason(request.reason());
        report.setCategory(normalizeCategory(request.category()));
        if (wallReport) {
            ProfilePost wall = wallStores.posts().findById(request.profilePostId())
                    .orElseThrow(() -> new NotFoundException("Publicación del muro", request.profilePostId()));
            if (wall.getAuthor().isStaff()) {
                throw new BadRequestException(
                        "Las publicaciones del equipo del foro no se pueden denunciar. Escribe a la administración"
                                + " si consideras que un miembro del equipo ha actuado incorrectamente.");
            }
            if (wall.getAuthor().getUsername().equals(reporterUsername)) {
                throw new BadRequestException("No puedes denunciar tus propias publicaciones.");
            }
            if (!reportRepository.findByReporterUsernameAndProfilePostIdAndStatus(reporterUsername,
                    wall.getId(), ReportStatus.OPEN).isEmpty()) {
                throw new ConflictException("Ya denunciaste esta publicación y sigue pendiente de revisión.");
            }
            report.setProfilePost(wall);
        } else {
            Post post = postRepository.findWithRelationsById(request.postId())
                    .orElseThrow(() -> new NotFoundException("Mensaje", request.postId()));
            // What the reporter cannot read, the reporter cannot report: the
            // answer (with the excerpt) would otherwise show held content.
            PostVisibility.require(post, reporter);
            if (post.getAuthor().isStaff()) {
                throw new BadRequestException(
                        "Los mensajes del equipo del foro no se pueden denunciar. Escribe a la administración"
                                + " si consideras que un miembro del equipo ha actuado incorrectamente.");
            }
            if (post.getAuthor().getUsername().equals(reporterUsername)) {
                throw new BadRequestException("No puedes denunciar tus propios mensajes.");
            }
            if (!reportRepository.findByReporterUsernameAndPostIdAndStatus(reporterUsername, post.getId(),
                    ReportStatus.OPEN).isEmpty()) {
                throw new ConflictException("Ya denunciaste este mensaje y sigue pendiente de revisión.");
            }
            report.setPost(post);
        }
        ReportDto created = toDto(reportRepository.save(report));
        if (CATEGORY_CONCERN.equals(report.getCategory())) {
            // «Me preocupa esta persona»: besides the report, the team gets a
            // signal in the safety queue, which is where support is organised.
            safety.raiseFromReport(reporter, report.getPost(), report.getProfilePost(), request.reason());
        }
        return created;
    }

    /**
     * Quick staff action: flags a message as spam straight into the queue.
     */
    @Transactional
    public ReportDto flagSpam(long postId, String moderatorUsername) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser moderator = requireUser(moderatorUsername);
        Report report = new Report();
        report.setPost(post);
        report.setReporter(moderator);
        report.setReason("Marcado como spam por el equipo de moderación (@" + moderatorUsername + ").");
        report.setCategory("SPAM");
        reportRepository.save(report);
        log(moderatorUsername, ModAction.SPAM_FLAG, "MENSAJE", "Mensaje #" + postId,
                "En «" + post.getThread().getTitle() + "»");
        return toDto(report);
    }

    /**
     * Lists the moderation queue, optionally filtered by status.
     */
    @Transactional(readOnly = true)
    public PageResponse<ReportDto> list(String status, int page, int size) {
        Page<Report> reports = status == null
                ? reportRepository.findAllByOrderByCreatedAtDesc(Pagination.limited(page, size))
                : reportRepository.findByStatusOrderByCreatedAtDesc(parseStatus(status),
                        Pagination.limited(page, size));
        // The subjects of the whole page are resolved in two reads (messages,
        // wall posts) instead of one per row: the queue used to cost three
        // statements per complaint, whatever its length.
        Map<Long, Post> posts = postsOf(reports.getContent());
        Map<Long, ProfilePost> walls = wallPostsOf(reports.getContent());
        List<ReportDto> items = reports.getContent().stream()
                .map(report -> toDto(report,
                        report.getPostId() == null ? null : posts.get(report.getPostId()),
                        report.getProfilePostId() == null ? null : walls.get(report.getProfilePostId())))
                .toList();
        return new PageResponse<>(items, reports.getNumber(), reports.getSize(),
                reports.getTotalElements(), reports.getTotalPages());
    }

    /** The reported messages of a page that are still visible, by id. */
    private Map<Long, Post> postsOf(List<Report> reports) {
        List<Long> ids = reports.stream().map(Report::getPostId).filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        return postRepository.findWithRelationsByIdIn(ids).stream()
                .collect(Collectors.toMap(Post::getId, Function.identity()));
    }

    /** The reported wall posts of a page that are still visible, by id. */
    private Map<Long, ProfilePost> wallPostsOf(List<Report> reports) {
        List<Long> ids = reports.stream().map(Report::getProfilePostId).filter(Objects::nonNull).distinct().toList();
        if (ids.isEmpty()) {
            return Map.of();
        }
        return wallStores.posts().findWithRelationsByIdIn(ids).stream()
                .collect(Collectors.toMap(ProfilePost::getId, Function.identity()));
    }

    /**
     * Marks a report as handled: the content broke the rules.
     */
    @Transactional
    public ReportDto resolve(long reportId, String moderatorUsername, String note) {
        return closeOne(requireOpen(reportId), ReportStatus.RESOLVED, requireUser(moderatorUsername), note);
    }

    /**
     * Dismisses a report: the reviewed content was fine.
     */
    @Transactional
    public ReportDto dismiss(long reportId, String moderatorUsername, String note) {
        return closeOne(requireOpen(reportId), ReportStatus.DISMISSED, requireUser(moderatorUsername), note);
    }

    /**
     * Closes a batch of queued reports with a single verdict. Reports that no
     * longer exist or were already reviewed are skipped instead of failing the
     * whole batch, and every verdict is audited on its own.
     */
    @Transactional
    public BulkReportResultDto bulkClose(BulkReportRequest request, String moderatorUsername) {
        ForumUser moderator = requireUser(moderatorUsername);
        ReportStatus verdict = request.action() == BulkReportAction.RESOLVE
                ? ReportStatus.RESOLVED
                : ReportStatus.DISMISSED;
        List<Long> selected = request.ids().stream().filter(Objects::nonNull).distinct().toList();
        int processed = 0;
        for (Long reportId : selected) {
            Report report = reportRepository.findById(reportId).orElse(null);
            if (report != null && report.getStatus() == ReportStatus.OPEN) {
                closeOne(report, verdict, moderator, request.note());
                processed++;
            }
        }
        return new BulkReportResultDto(selected.size(), processed, selected.size() - processed);
    }

    /**
     * Writes the verdict, notifies the reporter and records the audit entry.
     */
    private ReportDto closeOne(Report report, ReportStatus verdict, ForumUser moderator, String note) {
        close(report, verdict, moderator, note);
        ModAction action = verdict == ReportStatus.RESOLVED ? ModAction.RESOLVE_REPORT : ModAction.DISMISS_REPORT;
        log(moderator.getUsername(), action, TARGET_REPORT, "Denuncia #" + report.getId(), note);
        return toDto(report);
    }

    /**
     * Returns the audit trail page shown to the staff.
     */
    @Transactional(readOnly = true)
    public PageResponse<LogEntryDto> listLog(int page, int size, String action, String moderator) {
        ModAction actionEnum = null;
        if (action != null && !action.isBlank()) {
            try {
                actionEnum = ModAction.valueOf(action.trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ignored) {
                throw new BadRequestException("Acción de auditoría desconocida: {0}", action);
            }
        }
        String moderatorName = moderator == null || moderator.isBlank()
                ? null : moderator.trim().toLowerCase(Locale.ROOT);
        Pageable pageRequest = Pagination.limited(page, size);
        Page<ModerationLog> entries = (actionEnum == null && moderatorName == null)
                ? logRepository.findAllByOrderByCreatedAtDesc(pageRequest)
                : logRepository.search(actionEnum, moderatorName, pageRequest);
        Page<LogEntryDto> mapped = entries.map(this::toLogDto);
        return new PageResponse<>(mapped.getContent(), mapped.getNumber(), mapped.getSize(),
                mapped.getTotalElements(), mapped.getTotalPages());
    }

    /**
     * Private staff notes about a member, newest first.
     */
    @Transactional(readOnly = true)
    public List<MemberNoteDto> memberNotes(String targetUsername) {
        ForumUser target = requireUser(targetUsername);
        return noteRepository.findByUserIdOrderByCreatedAtDescIdDesc(target.getId()).stream()
                .map(ModerationService::toNoteDto)
                .toList();
    }

    /**
     * Adds a private staff note about a member and audits the action.
     */
    @Transactional
    public MemberNoteDto addMemberNote(String authorUsername, String targetUsername, String note) {
        String clean = note == null ? "" : note.trim();
        if (clean.isEmpty()) {
            throw new BadRequestException("La nota no puede quedar vacía.");
        }
        ForumUser author = requireUser(authorUsername);
        ForumUser target = requireUser(targetUsername);
        MemberNote saved = noteRepository.save(new MemberNote(target, author, truncate(clean, 1000)));
        log(authorUsername, ModAction.MEMBER_NOTE, TARGET_USER, target.getUsername(),
                "Nota del equipo añadida");
        return toNoteDto(saved);
    }

    /**
     * Removes a staff note. Only its author or an administrator.
     */
    @Transactional
    public void removeMemberNote(String viewerUsername, long noteId) {
        MemberNote note = noteRepository.findById(noteId)
                .orElseThrow(() -> new NotFoundException("Nota", noteId));
        ForumUser viewer = requireUser(viewerUsername);
        if (!note.getAuthor().getId().equals(viewer.getId()) && !viewer.isAdmin()) {
            throw new ForbiddenException("Solo el autor de la nota o un administrador pueden borrarla.");
        }
        note.markDeleted(viewer.getId());
        log(viewerUsername, ModAction.MEMBER_NOTE_REMOVED, TARGET_USER, note.getUser().getUsername(),
                "Nota del equipo eliminada");
        audit.record(viewerUsername, "record_deleted", "Nota del equipo " + noteId + " retirada");
    }

    private static MemberNoteDto toNoteDto(MemberNote note) {
        return new MemberNoteDto(note.getId(), note.getAuthor().getUsername(),
                note.getNote(), note.getCreatedAt());
    }

    /**
     * Aggregates the headline counters of the moderation dashboard.
     */
    @Transactional(readOnly = true)
    public ModerationOverviewDto overview() {
        return new ModerationOverviewDto(
                reportRepository.countByStatus(ReportStatus.OPEN),
                reportRepository.countByStatus(ReportStatus.RESOLVED),
                userRepository.countByBannedTrue(),
                userRepository.countByMutedUntilAfter(Instant.now()),
                threadRepository.countHiddenThreads(),
                logRepository.countBy(),
                counters.activeBans(),
                counters.openAppeals(),
                counters.isolations(),
                counters.warnings(),
                postRepository.countByQuarantinedTrue());
    }

    /**
     * Everything waiting for a human verdict (reports, appeals and held
     * messages), as three counts plus their sum instead of the whole
     * dashboard: the staff bar polls it alongside the notification badges.
     */
    @Transactional(readOnly = true)
    public PendingCountDto pendingCount() {
        return new PendingCountDto(reportRepository.countByStatus(ReportStatus.OPEN),
                counters.openAppeals(), postRepository.countByQuarantinedTrue());
    }

    /**
     * Records an audited staff action. Called by every moderation use case.
     */
    @Transactional
    public void log(String moderatorUsername, ModAction action, String targetType, String targetLabel,
            String detail) {
        ModerationLog entry = new ModerationLog();
        entry.setModerator(requireUser(moderatorUsername));
        entry.setAction(action);
        entry.setTargetType(targetType);
        entry.setTargetLabel(truncate(targetLabel, 200));
        entry.setDetail(truncate(detail, 400));
        logRepository.save(entry);
    }

    private Report requireOpen(long reportId) {
        Report report = reportRepository.findById(reportId)
                .orElseThrow(() -> new NotFoundException("Denuncia", reportId));
        if (report.getStatus() != ReportStatus.OPEN) {
            throw new BadRequestException("Esa denuncia ya fue revisada.");
        }
        return report;
    }

    private void close(Report report, ReportStatus status, ForumUser moderator, String note) {
        report.setStatus(status);
        report.setResolutionNote(note);
        report.setHandledBy(moderator);
        report.setHandledAt(Instant.now());
        reportRepository.save(report);
        MessageKey outcome = MessageKey.of(status == ReportStatus.RESOLVED ? "resuelta" : "descartada");
        Notice verdict;
        Post reportedPost = reportedPost(report);
        ProfilePost reportedWall = reportedWallPost(report);
        if (reportedPost != null) {
            String title = reportedPost.getThread().getTitle();
            verdict = Notice.of("Tu denuncia sobre «{0}» fue {1}.", title, outcome);
            notificationService.notify(report.getReporter(), report.getHandledBy(), NotificationType.REPORT_CLOSED,
                    reportedPost.getThread().getId(), reportedPost.getId(), title, verdict);
        } else if (reportedWall != null) {
            verdict = Notice.of("Tu denuncia sobre el muro de @{0} fue {1}.", reportedWall.getOwner().getUsername(),
                    outcome);
            notificationService.notifyOnProfile(report.getReporter(), report.getHandledBy(),
                    NotificationType.REPORT_CLOSED, reportedWall.getOwner().getUsername(), verdict);
        } else {
            // The reported content was deleted before the review: the verdict
            // still reaches the reporter, without a link to follow.
            verdict = Notice.of("Tu denuncia sobre un contenido eliminado fue {0}.", outcome);
            notificationService.notify(report.getReporter(), report.getHandledBy(), NotificationType.REPORT_CLOSED,
                    null, null, verdict);
        }
    }

    /**
     * Renders one complaint. A complaint whose content was deleted before the
     * review keeps its place in the queue, without subject, so the moderation
     * history of the reporter and of the member is not lost.
     */
    /**
     * The reported message, or {@code null} when there is nothing to show: the
     * report was filed without subject, or its content was deleted. Asking the
     * repository instead of touching the association is what keeps the queue
     * standing when the content is gone —the lazy proxy of a hidden row fails
     * rather than answering «not found»—.
     */
    private Post reportedPost(Report report) {
        return report.getPostId() == null ? null : postRepository.findById(report.getPostId()).orElse(null);
    }

    /** The reported wall post, or {@code null}: same rule as {@link #reportedPost}. */
    private ProfilePost reportedWallPost(Report report) {
        return report.getProfilePostId() == null ? null
                : wallStores.posts().findById(report.getProfilePostId()).orElse(null);
    }

    private ReportDto toDto(Report report) {
        return toDto(report, reportedPost(report), reportedWallPost(report));
    }

    /**
     * Renders one complaint with its subjects already resolved ({@code null}
     * when there is nothing to show).
     */
    private ReportDto toDto(Report report, Post post, ProfilePost wall) {
        String reporter = report.getReporter().getUsername();
        String handledBy = report.getHandledBy() == null ? null : report.getHandledBy().getUsername();
        if (post == null && wall == null) {
            return new ReportDto(report.getId(), 0, null, 0, null, reporter, report.getReason(), report.getCategory(),
                    report.getStatus().name(), report.getResolutionNote(), handledBy,
                    report.getCreatedAt(), report.getHandledAt(), ReportDto.CONTEXT_DELETED,
                    ReportDto.LABEL_DELETED, null, null);
        }
        if (post != null) {
            return new ReportDto(report.getId(), post.getId(), post.getPublicKey(),
                    post.getThread().getId(), post.getThread().getTitle(),
                    reporter, report.getReason(), report.getCategory(), report.getStatus().name(),
                    report.getResolutionNote(), handledBy, report.getCreatedAt(), report.getHandledAt(),
                    ReportDto.CONTEXT_THREAD, post.getThread().getTitle(), null,
                    new ReportedContentDto(post.getAuthor().getUsername(),
                            FormatUtils.excerpt(post.getContent(), EXCERPT_LENGTH),
                            post.getCreatedAt(), post.isSensitiveContent()));
        }
        String label = "Muro de " + wall.getOwner().getUsername();
        return new ReportDto(report.getId(), 0, null, 0, null, reporter, report.getReason(), report.getCategory(),
                report.getStatus().name(), report.getResolutionNote(), handledBy,
                report.getCreatedAt(), report.getHandledAt(), ReportDto.CONTEXT_WALL, label,
                wall.getOwner().getUsername(),
                new ReportedContentDto(wall.getAuthor().getUsername(),
                        FormatUtils.excerpt(wall.getBody(), EXCERPT_LENGTH),
                        wall.getCreatedAt(), false));
    }

    /**
     * Renders one audit-trail entry. Shared with the member history view.
     */
    public LogEntryDto toLogDto(ModerationLog entry) {
        return new LogEntryDto(entry.getId(), entry.getModerator().getUsername(), entry.getAction().name(),
                entry.getTargetType(), entry.getTargetLabel(), entry.getDetail(), entry.getCreatedAt());
    }

    private String normalizeCategory(String category) {
        if ("SPAM".equalsIgnoreCase(category)) {
            return "SPAM";
        }
        return CATEGORY_CONCERN.equalsIgnoreCase(category) ? CATEGORY_CONCERN : "RULE_BREAK";
    }

    private ReportStatus parseStatus(String status) {
        try {
            return ReportStatus.valueOf(status);
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException("Estado de denuncia desconocido: {0}", status);
        }
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private String truncate(String text, int maxLength) {
        if (text == null) {
            return null;
        }
        return text.length() <= maxLength ? text : text.substring(0, maxLength);
    }
}
