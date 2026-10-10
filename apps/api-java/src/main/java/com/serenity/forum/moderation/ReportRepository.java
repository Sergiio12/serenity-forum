package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

/**
 * Persistence access for {@link Report} entities.
 */
public interface ReportRepository extends JpaRepository<Report, Long> {

    /**
     * Lists reports by lifecycle status, newest first, with the reporter and
     * the handling moderator fetched: the queue renders both on every row.
     */
    @Query(value = "select r from Report r join fetch r.reporter left join fetch r.handledBy "
            + "where r.status = :status order by r.createdAt desc, r.id desc",
            countQuery = "select count(r) from Report r where r.status = :status")
    Page<Report> findByStatusOrderByCreatedAtDesc(@Param("status") ReportStatus status, Pageable pageable);

    /**
     * Lists reports of every status, newest first; same fetches as above.
     */
    @Query(value = "select r from Report r join fetch r.reporter left join fetch r.handledBy "
            + "order by r.createdAt desc, r.id desc",
            countQuery = "select count(r) from Report r")
    Page<Report> findAllByOrderByCreatedAtDesc(Pageable pageable);

    /** Reports one member filed, newest first (data export). */
    List<Report> findByReporterIdOrderByCreatedAtDesc(Long reporterId, Pageable pageable);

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

    /**
     * Times a member's forum messages have been reported, any status.
     */
    long countByPostAuthorUsername(String username);

    /**
     * Times a member's forum messages have been reported, one status.
     */
    long countByPostAuthorUsernameAndStatus(String username, ReportStatus status);

    /**
     * Times a member's wall posts have been reported, any status.
     */
    long countByProfilePostAuthorUsername(String username);

    /**
     * Times a member's wall posts have been reported, one status.
     */
    long countByProfilePostAuthorUsernameAndStatus(String username, ReportStatus status);

    /**
     * Complaints a member has filed themselves.
     */
    long countByReporterUsername(String username);
}
