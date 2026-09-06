package com.serenity.forum.moderation;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Report queue use cases: filing complaints and reviewing them as staff.
 */
@Service
public class ModerationService {

    private static final String TARGET_REPORT = "DENUNCIA";

    private final ReportRepository reportRepository;
    private final ModerationLogRepository logRepository;
    private final PostRepository postRepository;
    private final ForumThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final ModerationCounters counters;

    public ModerationService(ReportRepository reportRepository, ModerationLogRepository logRepository,
            PostRepository postRepository, ForumThreadRepository threadRepository, UserRepository userRepository,
            NotificationService notificationService, ModerationCounters counters) {
        this.reportRepository = reportRepository;
        this.logRepository = logRepository;
        this.postRepository = postRepository;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.counters = counters;
    }

    /**
     * Files a new complaint about a message, refusing duplicates while one is open.
     */
    @Transactional
    public ReportDto create(String reporterUsername, CreateReportRequest request) {
        Post post = postRepository.findWithRelationsById(request.postId())
                .orElseThrow(() -> new NotFoundException("Mensaje", request.postId()));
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
        ForumUser reporter = requireUser(reporterUsername);
        Report report = new Report();
        report.setPost(post);
        report.setReporter(reporter);
        report.setReason(request.reason());
        report.setCategory(normalizeCategory(request.category()));
        return toDto(reportRepository.save(report));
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
                ? reportRepository.findAllByOrderByCreatedAtDesc(PageRequest.of(page, size))
                : reportRepository.findByStatusOrderByCreatedAtDesc(parseStatus(status), PageRequest.of(page, size));
        return new PageResponse<>(reports.map(this::toDto).getContent(), reports.getNumber(), reports.getSize(),
                reports.getTotalElements(), reports.getTotalPages());
    }

    /**
     * Marks a report as handled: the content broke the rules.
     */
    @Transactional
    public ReportDto resolve(long reportId, String moderatorUsername, String note) {
        Report report = requireOpen(reportId);
        close(report, ReportStatus.RESOLVED, moderatorUsername, note);
        log(moderatorUsername, ModAction.RESOLVE_REPORT, TARGET_REPORT, "Denuncia #" + reportId, note);
        return toDto(report);
    }

    /**
     * Dismisses a report: the reviewed content was fine.
     */
    @Transactional
    public ReportDto dismiss(long reportId, String moderatorUsername, String note) {
        Report report = requireOpen(reportId);
        close(report, ReportStatus.DISMISSED, moderatorUsername, note);
        log(moderatorUsername, ModAction.DISMISS_REPORT, TARGET_REPORT, "Denuncia #" + reportId, note);
        return toDto(report);
    }

    /**
     * Returns the audit trail page shown to the staff.
     */
    @Transactional(readOnly = true)
    public PageResponse<LogEntryDto> listLog(int page, int size) {
        Page<ModerationLog> entries = logRepository.findAllByOrderByCreatedAtDesc(PageRequest.of(page, size));
        Page<LogEntryDto> mapped = entries.map(this::toLogDto);
        return new PageResponse<>(mapped.getContent(), mapped.getNumber(), mapped.getSize(),
                mapped.getTotalElements(), mapped.getTotalPages());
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
                threadRepository.countByDeletedTrue(),
                logRepository.countBy(),
                counters.activeBans(),
                counters.openAppeals(),
                counters.isolations(),
                counters.warnings());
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

    private void close(Report report, ReportStatus status, String moderatorUsername, String note) {
        report.setStatus(status);
        report.setResolutionNote(note);
        report.setHandledBy(requireUser(moderatorUsername));
        report.setHandledAt(Instant.now());
        reportRepository.save(report);
        String verdict = status == ReportStatus.RESOLVED
                ? "Tu denuncia sobre «" + report.getPost().getThread().getTitle() + "» fue resuelta."
                : "Tu denuncia sobre «" + report.getPost().getThread().getTitle() + "» fue descartada.";
        notificationService.notify(report.getReporter(), report.getHandledBy(), NotificationType.REPORT_CLOSED,
                report.getPost().getThread().getId(), report.getPost().getThread().getTitle(), verdict);
    }

    private ReportDto toDto(Report report) {
        Post post = report.getPost();
        return new ReportDto(report.getId(), post.getId(), post.getThread().getId(), post.getThread().getTitle(),
                report.getReporter().getUsername(), report.getReason(), report.getCategory(),
                report.getStatus().name(), report.getResolutionNote(),
                report.getHandledBy() == null ? null : report.getHandledBy().getUsername(),
                report.getCreatedAt(), report.getHandledAt());
    }

    /**
     * Renders one audit-trail entry. Shared with the member history view.
     */
    public LogEntryDto toLogDto(ModerationLog entry) {
        return new LogEntryDto(entry.getId(), entry.getModerator().getUsername(), entry.getAction().name(),
                entry.getTargetType(), entry.getTargetLabel(), entry.getDetail(), entry.getCreatedAt());
    }

    private String normalizeCategory(String category) {
        return "SPAM".equalsIgnoreCase(category) ? "SPAM" : "RULE_BREAK";
    }

    private ReportStatus parseStatus(String status) {
        try {
            return ReportStatus.valueOf(status);
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException("Estado de denuncia desconocido: " + status);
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
