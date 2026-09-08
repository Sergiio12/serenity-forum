package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Persistence access for {@link Report} entities.
 */
public interface ReportRepository extends JpaRepository<Report, Long> {

    /**
     * Lists reports by lifecycle status, newest first.
     */
    Page<Report> findByStatusOrderByCreatedAtDesc(ReportStatus status, Pageable pageable);

    /**
     * Lists reports of every status, newest first.
     */
    Page<Report> findAllByOrderByCreatedAtDesc(Pageable pageable);

    /**
     * Counts the reports currently awaiting review.
     */
    long countByStatus(ReportStatus status);

    /**
     * Detects duplicated open complaints about the same post by the same member.
     */
    List<Report> findByReporterUsernameAndPostIdAndStatus(String reporterUsername, Long postId, ReportStatus status);

    /**
     * Detects duplicated open complaints about the same wall post.
     */
    List<Report> findByReporterUsernameAndProfilePostIdAndStatus(String reporterUsername, Long profilePostId,
            ReportStatus status);
}
