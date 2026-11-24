package com.serenity.forum.safety;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.FormatUtils;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationLog;
import com.serenity.forum.moderation.ModerationLogRepository;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.profilepost.ProfilePost;
import com.serenity.forum.profilepost.ProfilePostComment;
import com.serenity.forum.profilepost.WallStores;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.automod.WordMatcher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Safety signals: detection of language that may mean a member is at risk,
 * escalation to the team, support for the author and the audit of all of it.
 *
 * <p>What this service never does, by design (ADR 0012): it never blocks,
 * holds or edits a message —a person asking for help is not silenced—, it
 * never tells the author they «were flagged», it never reads private
 * conversations, and it never decides anything about a person: the lexicon
 * produces a signal, a human produces the outcome.</p>
 */
@Service
public class SafetySignalService {

    private static final Logger LOG = LoggerFactory.getLogger(SafetySignalService.class);

    private static final String TARGET_SIGNAL = "SEÑAL";
    private static final String TARGET_LEXICON = "LÉXICO DE APOYO";
    private static final int EXCERPT_LENGTH = 320;
    private static final int MAX_TERMS_LENGTH = 400;
    private static final int MAX_NOTE_LENGTH = 200;

    /** Reviewed signals older than this leave the table. */
    static final Duration RETENTION = Duration.ofDays(180);

    private final SafetySignalRepository signals;
    private final SafetyTermRepository terms;
    private final SafetyLexicon lexicon;
    private final SafetyScreener screener;
    private final UserRepository users;
    private final UserMapper userMapper;
    private final PostRepository posts;
    private final WallStores wall;
    private final NotificationService notifications;
    private final ModerationLogRepository moderationLog;
    private final AuditService audit;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public SafetySignalService(SafetySignalRepository signals, SafetyTermRepository terms, SafetyLexicon lexicon,
            SafetyScreener screener, UserRepository users, UserMapper userMapper, PostRepository posts,
            WallStores wall, NotificationService notifications, ModerationLogRepository moderationLog,
            AuditService audit) {
        this.signals = signals;
        this.terms = terms;
        this.lexicon = lexicon;
        this.screener = screener;
        this.users = users;
        this.userMapper = userMapper;
        this.posts = posts;
        this.wall = wall;
        this.notifications = notifications;
        this.moderationLog = moderationLog;
        this.audit = audit;
    }

    // ── Detection ────────────────────────────────────────────────────────────

    /**
     * Screens a message of a thread (opening or reply, new or edited). Returns
     * whether the author should be offered support. The thread title travels
     * with the opening message so a title alone can raise the signal.
     */
    @Transactional
    public boolean screenPost(Post post, ForumThread thread, String title) {
        ForumUser author = post.getAuthor();
        if (exempt(author)) {
            return false;
        }
        String text = title == null ? post.getContent() : title + "\n" + post.getContent();
        SafetyScreening screening = screener.screen(text);
        if (!screening.matched()) {
            return false;
        }
        if (signals.existsByPostIdAndStatus(post.getId(), SafetySignalStatus.OPEN)) {
            return true;
        }
        SafetySignal signal = baseSignal(author, screening, SafetySignalSource.LEXICON);
        signal.setContentType(SafetyContentType.POST);
        signal.setPostId(post.getId());
        signal.setThreadId(thread.getId());
        open(signal, author);
        return true;
    }

    /**
     * Screens a wall post. Same contract as {@link #screenPost}.
     */
    @Transactional
    public boolean screenWallPost(ProfilePost post) {
        ForumUser author = post.getAuthor();
        if (exempt(author)) {
            return false;
        }
        SafetyScreening screening = screener.screen(post.getBody());
        if (!screening.matched()) {
            return false;
        }
        if (signals.existsByProfilePostIdAndProfileCommentIdIsNullAndStatus(post.getId(), SafetySignalStatus.OPEN)) {
            return true;
        }
        SafetySignal signal = baseSignal(author, screening, SafetySignalSource.LEXICON);
        signal.setContentType(SafetyContentType.PROFILE_POST);
        signal.setProfilePostId(post.getId());
        open(signal, author);
        return true;
    }

    /**
     * Screens a comment on a wall post. Same contract as {@link #screenPost}.
     */
    @Transactional
    public boolean screenWallComment(ProfilePostComment comment) {
        ForumUser author = comment.getAuthor();
        if (exempt(author)) {
            return false;
        }
        SafetyScreening screening = screener.screen(comment.getBody());
        if (!screening.matched()) {
            return false;
        }
        if (signals.existsByProfileCommentIdAndStatus(comment.getId(), SafetySignalStatus.OPEN)) {
            return true;
        }
        SafetySignal signal = baseSignal(author, screening, SafetySignalSource.LEXICON);
        signal.setContentType(SafetyContentType.PROFILE_COMMENT);
        signal.setProfilePostId(comment.getPost().getId());
        signal.setProfileCommentId(comment.getId());
        open(signal, author);
        return true;
    }

    /**
     * A member is worried about the author of a message («Me preocupa esta
     * persona»). Always HIGH: a human already judged it worth saying, and the
     * cost of a false alarm here is one look by the team.
     */
    @Transactional
    public void raiseFromReport(ForumUser reporter, Post post, ProfilePost wallPost, String note) {
        ForumUser subject = post != null ? post.getAuthor() : wallPost.getAuthor();
        SafetySignal signal = new SafetySignal();
        signal.setUser(subject);
        signal.setSource(SafetySignalSource.MEMBER_REPORT);
        signal.setSeverity(SafetySeverity.HIGH);
        signal.setReporter(reporter);
        signal.setReporterNote(truncate(note, 400));
        if (post != null) {
            signal.setContentType(SafetyContentType.POST);
            signal.setPostId(post.getId());
            signal.setThreadId(post.getThread().getId());
        } else {
            signal.setContentType(SafetyContentType.PROFILE_POST);
            signal.setProfilePostId(wallPost.getId());
        }
        open(signal, subject);
    }

    /**
     * The team is exempt, as it is from the word filters: moderators quote the
     * very phrases of the lexicon when they write guidelines and when they
     * answer, and every one of those would be a false alarm. A member of the
     * team in difficulty has colleagues who know them, which no lexicon does.
     */
    private static boolean exempt(ForumUser author) {
        return author == null || author.isStaff();
    }

    private static SafetySignal baseSignal(ForumUser author, SafetyScreening screening, SafetySignalSource source) {
        SafetySignal signal = new SafetySignal();
        signal.setUser(author);
        signal.setSource(source);
        signal.setSeverity(screening.severity());
        signal.setMatchedTerms(truncate(String.join(", ", screening.terms()), MAX_TERMS_LENGTH));
        signal.setAssessedBy(screening.assessedBy());
        signal.setAssessmentNote(screening.note() == null ? null : truncate(screening.note(), MAX_NOTE_LENGTH));
        return signal;
    }

    /**
     * Persists the signal and tells the team. A HIGH signal pages every staff
     * account through the bell (and push, when they enabled it) unless the
     * member already has one waiting —the queue is the source of truth, the
     * notification is only the nudge—; a MEDIUM one goes to the queue quietly
     * and shows in its counters. The audit trail records the fact without the
     * terms: which lexicon fired is a detail of the signal, not of the log.
     */
    private void open(SafetySignal signal, ForumUser subject) {
        boolean alreadyWaiting = signals.existsByUserIdAndStatus(subject.getId(), SafetySignalStatus.OPEN);
        SafetySignal saved = signals.save(signal);
        audit.record(AuditActors.SYSTEM, "safety_signal_opened", "Señal de apoyo " + saved.getPublicKey()
                + " abierta (" + saved.getSeverity() + ", " + saved.getSource() + ", " + saved.getContentType() + ")");
        if (saved.getSeverity() == SafetySeverity.HIGH && !alreadyWaiting) {
            pageTheTeam(saved, subject);
        }
        LOG.info("safety signal opened key={} severity={} source={} content={}", saved.getPublicKey(),
                saved.getSeverity(), saved.getSource(), saved.getContentType());
    }

    private void pageTheTeam(SafetySignal signal, ForumUser subject) {
        Notice message = Notice.of(
                "Señal de apoyo: un mensaje de {0} puede indicar que necesita ayuda. Revísalo en Moderación › Señales.",
                subject.getUsername());
        for (ForumUser staff : users.findByRoleInAndDeletedAtIsNull(List.of(Role.STAFF, Role.ADMIN))) {
            notifications.notify(staff, subject, NotificationType.SAFETY_SIGNAL, signal.getThreadId(),
                    signal.getPostId(), null, message);
        }
    }

    // ── Queue ────────────────────────────────────────────────────────────────

    /**
     * The queue as the team reads it, with the live excerpt of each content.
     */
    @Transactional(readOnly = true)
    public PageResponse<SafetySignalDto> queue(String status, int page, int size) {
        SafetySignalStatus filter = parseStatus(status);
        Pageable pageable = Pagination.limited(page, size);
        Page<SafetySignal> found = filter == null ? signals.queue(pageable) : signals.queue(filter, pageable);
        Subjects subjects = subjectsOf(found.getContent());
        List<SafetySignalDto> items = found.getContent().stream().map(signal -> toDto(signal, subjects)).toList();
        return new PageResponse<>(items, found.getNumber(), found.getSize(), found.getTotalElements(),
                found.getTotalPages());
    }

    /**
     * Headline counters for the console badge.
     */
    @Transactional(readOnly = true)
    public SafetyOverviewDto overview() {
        return new SafetyOverviewDto(signals.countByStatus(SafetySignalStatus.OPEN),
                signals.countByStatusAndSeverity(SafetySignalStatus.OPEN, SafetySeverity.HIGH),
                signals.countByStatus(SafetySignalStatus.REVIEWED));
    }

    /**
     * Recent signals about one member, for the context panel of the team.
     */
    @Transactional(readOnly = true)
    public List<SafetySignalDto> historyOf(String username) {
        ForumUser member = users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        List<SafetySignal> found = signals.findTop20ByUserIdOrderByCreatedAtDesc(member.getId());
        Subjects subjects = subjectsOf(found);
        return found.stream().map(signal -> toDto(signal, subjects)).toList();
    }

    /**
     * A person looked and decided. The verdict is written on the signal, in
     * the moderation log and in the security trail; the signal stays until the
     * retention window closes it. The reviewer's note stays on the signal
     * only (S-100): the moderation log is read with the audit permission, not
     * the safety one, and it never expires, so a copy there would outlive the
     * 180-day retention and the perimeter the note was written inside.
     */
    @Transactional
    public SafetySignalDto review(String key, String reviewerUsername, SafetyReviewRequest request) {
        SafetySignal signal = signals.findByPublicKeyForReview(key)
                .orElseThrow(() -> new NotFoundException("Señal de apoyo", key));
        if (signal.getStatus() != SafetySignalStatus.OPEN) {
            throw new BadRequestException("Esa señal ya fue revisada.");
        }
        ForumUser reviewer = requireUser(reviewerUsername);
        signal.setStatus(SafetySignalStatus.REVIEWED);
        signal.setOutcome(request.outcome());
        signal.setReviewNote(blankToNull(truncate(request.note(), 1000)));
        signal.setReviewedBy(reviewer);
        signal.setReviewedAt(Instant.now());
        log(reviewer, ModAction.SAFETY_REVIEWED, TARGET_SIGNAL, "Señal " + signal.getPublicKey(),
                "Revisada: " + request.outcome());
        audit.record(reviewerUsername, "safety_signal_reviewed",
                "Señal de apoyo " + signal.getPublicKey() + " revisada (" + request.outcome() + ")");
        return toDto(signal, subjectsOf(List.of(signal)));
    }

    // ── Lexicon administration ───────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<SafetyTermDto> listTerms() {
        Map<String, long[]> tally = termTally();
        return terms.findAllByOrderBySeverityAscPatternAsc().stream().map(term -> toTermDto(term, tally)).toList();
    }

    /**
     * Per term: how many kept signals named it and how many of those were
     * closed as false positives. One query over the signals still kept (the
     * retention bounds it), split in memory: the terms are stored as one
     * comma-separated string and the volume never justifies a side table.
     */
    private Map<String, long[]> termTally() {
        Map<String, long[]> tally = new HashMap<>();
        for (SafetyTermOutcome row : signals.termOutcomes()) {
            for (String term : row.matchedTerms().split(", ")) {
                long[] counts = tally.computeIfAbsent(term, ignored -> new long[2]);
                counts[0]++;
                if (row.outcome() == SafetyOutcome.FALSE_POSITIVE) {
                    counts[1]++;
                }
            }
        }
        return tally;
    }

    @Transactional
    public SafetyTermDto createTerm(String adminUsername, SafetyTermRequest request) {
        String pattern = WordMatcher.normalize(request.pattern());
        if (pattern.isBlank()) {
            throw new BadRequestException("La expresión no puede quedar vacía.");
        }
        if (terms.findByPattern(pattern).isPresent()) {
            throw new ConflictException("Esa expresión ya está en el léxico.");
        }
        ForumUser admin = requireUser(adminUsername);
        SafetyTerm saved;
        if (terms.revive(pattern, request.severity().name(), admin.getId()) > 0) {
            saved = terms.findByPattern(pattern)
                    .orElseThrow(() -> new ConflictException("Esa expresión ya está en el léxico."));
        } else {
            saved = terms.save(new SafetyTerm(pattern, request.severity()));
        }
        lexicon.invalidate();
        log(admin, ModAction.SAFETY_TERM_CREATED, TARGET_LEXICON, pattern,
                "Expresión añadida al léxico de apoyo (" + request.severity() + ")");
        return toTermDto(saved, termTally());
    }

    @Transactional
    public SafetyTermDto setTermEnabled(String adminUsername, long termId, boolean enabled) {
        SafetyTerm term = terms.findById(termId)
                .orElseThrow(() -> new NotFoundException("Expresión del léxico", termId));
        if (term.isEnabled() != enabled) {
            term.setEnabled(enabled);
            terms.save(term);
            lexicon.invalidate();
            log(requireUser(adminUsername), ModAction.SAFETY_TERM_TOGGLED, TARGET_LEXICON, term.getPattern(),
                    enabled ? "Expresión activada" : "Expresión desactivada");
        }
        return toTermDto(term, termTally());
    }

    @Transactional
    public void deleteTerm(String adminUsername, long termId) {
        SafetyTerm term = terms.findById(termId)
                .orElseThrow(() -> new NotFoundException("Expresión del léxico", termId));
        ForumUser admin = requireUser(adminUsername);
        term.markDeleted(admin.getId());
        terms.save(term);
        lexicon.invalidate();
        log(admin, ModAction.SAFETY_TERM_REMOVED, TARGET_LEXICON, term.getPattern(), "Expresión retirada");
        audit.record(adminUsername, "record_deleted", "Expresión del léxico de apoyo " + termId + " retirada");
    }

    // ── Privacy ──────────────────────────────────────────────────────────────

    /**
     * Erasure of a member's account takes their signals with it: a note that
     * somebody once wrote in a certain way is not something a tombstone keeps.
     */
    @Transactional
    public void eraseAllOf(ForumUser member) {
        int removed = signals.deleteAllOfUser(member.getId());
        if (removed > 0) {
            audit.record(AuditActors.currentUsername().orElse(AuditActors.SYSTEM), "safety_signals_erased",
                    removed + " señales de apoyo borradas con la cuenta de " + member.getUsername());
        }
    }

    /**
     * Retention: reviewed signals older than {@link #RETENTION} are deleted
     * every night. The moderation log keeps the decision; the pointer to
     * what somebody wrote does not need to outlive it.
     */
    @Scheduled(cron = "0 15 4 * * *")
    @Transactional
    public void purgeReviewed() {
        int removed = signals.purgeReviewedBefore(Instant.now().minus(RETENTION));
        if (removed > 0) {
            audit.record(AuditActors.SYSTEM, "safety_signals_purged",
                    removed + " señales de apoyo revisadas eliminadas por retención");
            LOG.info("safety signals purged by retention: {}", removed);
        }
    }

    // ── Mapping ──────────────────────────────────────────────────────────────

    /**
     * What a page of signals points at, each kind read once for the whole
     * page: the messages, the wall posts, the wall comments and the cards of
     * the members concerned.
     */
    private record Subjects(Map<Long, Post> posts, Map<Long, ProfilePost> wallPosts,
            Map<Long, ProfilePostComment> comments, Map<Long, MemberCardDto> cards) {
    }

    private Subjects subjectsOf(List<SafetySignal> page) {
        return new Subjects(postsOf(page), wallPostsOf(page), commentsOf(page),
                userMapper.toCards(page.stream().map(SafetySignal::getUser).toList()));
    }

    private SafetySignalDto toDto(SafetySignal signal, Subjects subjects) {
        Post post = signal.getPostId() == null ? null : subjects.posts().get(signal.getPostId());
        ProfilePost wallPost = signal.getProfilePostId() == null ? null
                : subjects.wallPosts().get(signal.getProfilePostId());
        ProfilePostComment comment = signal.getProfileCommentId() == null ? null
                : subjects.comments().get(signal.getProfileCommentId());
        String excerpt = null;
        boolean deleted;
        String threadKey = null;
        String threadTitle = null;
        String postKey = null;
        String owner = null;
        switch (signal.getContentType()) {
            case POST -> {
                deleted = post == null;
                if (post != null) {
                    excerpt = FormatUtils.excerpt(post.getContent(), EXCERPT_LENGTH);
                    threadKey = post.getThread().getPublicKey();
                    threadTitle = post.getThread().getTitle();
                    postKey = post.getPublicKey();
                }
            }
            case PROFILE_POST -> {
                deleted = wallPost == null;
                if (wallPost != null) {
                    excerpt = FormatUtils.excerpt(wallPost.getBody(), EXCERPT_LENGTH);
                    owner = wallPost.getOwner().getUsername();
                }
            }
            case PROFILE_COMMENT -> {
                deleted = comment == null;
                if (comment != null) {
                    excerpt = FormatUtils.excerpt(comment.getBody(), EXCERPT_LENGTH);
                    owner = comment.getPost().getOwner().getUsername();
                }
            }
            default -> deleted = true;
        }
        List<String> matched = signal.getMatchedTerms() == null || signal.getMatchedTerms().isBlank()
                ? List.of()
                : Arrays.stream(signal.getMatchedTerms().split(", ")).toList();
        return new SafetySignalDto(signal.getPublicKey(), subjects.cards().get(signal.getUser().getId()),
                signal.getSource(),
                signal.getSeverity(), signal.getContentType(), signal.getThreadId(), threadKey, threadTitle,
                signal.getPostId(), postKey, signal.getProfilePostId(), signal.getProfileCommentId(), owner, excerpt,
                deleted, matched, signal.getReporter() == null ? null : signal.getReporter().getUsername(),
                signal.getReporterNote(), signal.getAssessedBy(), signal.getAssessmentNote(), signal.getStatus(),
                signal.getOutcome(), signal.getReviewNote(),
                signal.getReviewedBy() == null ? null : signal.getReviewedBy().getUsername(), signal.getReviewedAt(),
                signal.getCreatedAt());
    }

    private Map<Long, Post> postsOf(List<SafetySignal> page) {
        List<Long> ids = page.stream().map(SafetySignal::getPostId).filter(Objects::nonNull).distinct().toList();
        return ids.isEmpty() ? Map.of() : posts.findWithRelationsByIdIn(ids).stream()
                .collect(Collectors.toMap(Post::getId, Function.identity()));
    }

    private Map<Long, ProfilePost> wallPostsOf(List<SafetySignal> page) {
        List<Long> ids = page.stream().map(SafetySignal::getProfilePostId).filter(Objects::nonNull).distinct()
                .toList();
        return ids.isEmpty() ? Map.of() : wall.posts().findWithRelationsByIdIn(ids).stream()
                .collect(Collectors.toMap(ProfilePost::getId, Function.identity()));
    }

    private Map<Long, ProfilePostComment> commentsOf(List<SafetySignal> page) {
        List<Long> ids = page.stream().map(SafetySignal::getProfileCommentId).filter(Objects::nonNull).distinct()
                .toList();
        return ids.isEmpty() ? Map.of() : wall.comments().findAllById(ids).stream()
                .collect(Collectors.toMap(ProfilePostComment::getId, Function.identity()));
    }

    private static SafetyTermDto toTermDto(SafetyTerm term, Map<String, long[]> tally) {
        long[] counts = tally.getOrDefault(term.getPattern(), new long[2]);
        return new SafetyTermDto(term.getId(), term.getPattern(), term.getSeverity(), term.isEnabled(),
                term.getCreatedAt(), counts[0], counts[1]);
    }

    private void log(ForumUser moderator, ModAction action, String targetType, String targetLabel, String detail) {
        ModerationLog entry = new ModerationLog();
        entry.setModerator(moderator);
        entry.setAction(action);
        entry.setTargetType(targetType);
        entry.setTargetLabel(truncate(targetLabel, 200));
        entry.setDetail(truncate(detail, 400));
        moderationLog.save(entry);
    }

    private static SafetySignalStatus parseStatus(String status) {
        if (status == null || status.isBlank()) {
            return null;
        }
        try {
            return SafetySignalStatus.valueOf(status.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException unknown) {
            throw new BadRequestException("Estado de señal desconocido: {0}", status);
        }
    }

    private ForumUser requireUser(String username) {
        return users.findByUsername(username).orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private static String truncate(String text, int max) {
        if (text == null) {
            return null;
        }
        String trimmed = text.trim();
        return trimmed.length() <= max ? trimmed : trimmed.substring(0, max);
    }

    private static String blankToNull(String text) {
        return text == null || text.isBlank() ? null : text;
    }
}
