package com.serenity.forum.moderation;

import java.time.Instant;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;

/**
 * Builds the staff dossier that accompanies a complaint: warnings, notes,
 * sanctions and how often the member's content has been reported. Kept apart
 * from {@link ModerationService} so the queue use cases stay focused.
 */
@Service
public class MemberContextService {

    private final UserRepository userRepository;
    private final UserWarningRepository warningRepository;
    private final MemberNoteRepository noteRepository;
    private final ReportRepository reportRepository;
    private final BanRepository banRepository;
    private final UserIsolationRepository isolationRepository;

    public MemberContextService(UserRepository userRepository, UserWarningRepository warningRepository,
            MemberNoteRepository noteRepository, ReportRepository reportRepository, BanRepository banRepository,
            UserIsolationRepository isolationRepository) {
        this.userRepository = userRepository;
        this.warningRepository = warningRepository;
        this.noteRepository = noteRepository;
        this.reportRepository = reportRepository;
        this.banRepository = banRepository;
        this.isolationRepository = isolationRepository;
    }

    /**
     * Aggregates every moderation fact known about one member.
     */
    @Transactional(readOnly = true)
    public MemberContextDto of(String username) {
        ForumUser member = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        String name = member.getUsername();
        Instant now = Instant.now();
        Ban suspension = banRepository.findFirstByUserIdAndLiftedAtIsNullOrderByCreatedAtDescIdDesc(member.getId())
                .filter(ban -> ban.isActive(now))
                .orElse(null);
        return new MemberContextDto(name, member.getRole().name(), member.isStaff(), member.getCreatedAt(),
                warningRepository.sumPointsByUsername(name),
                warningRepository.countByUserUsername(name),
                noteRepository.countByUserId(member.getId()),
                reportedContent(name, null),
                reportedContent(name, ReportStatus.OPEN),
                reportRepository.countByReporterUsername(name),
                suspension != null,
                suspension == null ? null : suspension.getExpiresAt(),
                member.isMuted(),
                member.getMutedUntil(),
                isolationRepository.countByUserIdOrTargetId(member.getId(), member.getId()));
    }

    /**
     * Reports against the member's own content: forum messages plus wall posts,
     * either of every status or only of the given one.
     */
    private long reportedContent(String username, ReportStatus status) {
        long posts = status == null
                ? reportRepository.countByPostAuthorUsername(username)
                : reportRepository.countByPostAuthorUsernameAndStatus(username, status);
        long wallPosts = status == null
                ? reportRepository.countByProfilePostAuthorUsername(username)
                : reportRepository.countByProfilePostAuthorUsernameAndStatus(username, status);
        return posts + wallPosts;
    }
}
