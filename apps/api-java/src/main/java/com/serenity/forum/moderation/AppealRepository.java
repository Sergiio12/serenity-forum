package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

/**
 * Persistence for appeals against bans.
 */
public interface AppealRepository extends JpaRepository<Appeal, Long> {

    /**
     * Appeals by status for the console, with the appellant, the assignee and
     * the sanction fetched: every row renders the three.
     */
    @Query(value = "select a from Appeal a join fetch a.user join fetch a.ban left join fetch a.assignedTo "
            + "where a.status = :status order by a.createdAt desc, a.id desc",
            countQuery = "select count(a) from Appeal a where a.status = :status")
    Page<Appeal> findByStatusOrderByCreatedAtDesc(@Param("status") AppealStatus status, Pageable pageable);

    /** Every appeal; same fetches as above. */
    @Query(value = "select a from Appeal a join fetch a.user join fetch a.ban left join fetch a.assignedTo "
            + "order by a.createdAt desc, a.id desc",
            countQuery = "select count(a) from Appeal a")
    Page<Appeal> findAllByOrderByCreatedAtDesc(Pageable pageable);

    Optional<Appeal> findByBanId(Long banId);

    /** Serialize assignment and resolution before checking the current decision. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Appeal a where a.id = :id")
    Optional<Appeal> findByIdForUpdate(@Param("id") long id);

    /** Appeals one member wrote, newest first (data export). */
    List<Appeal> findByUserIdOrderByCreatedAtDesc(Long userId, Pageable pageable);

    boolean existsByBanId(Long banId);

    long countByStatus(AppealStatus status);
}
