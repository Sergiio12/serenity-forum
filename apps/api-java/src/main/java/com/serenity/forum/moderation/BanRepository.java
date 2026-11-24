package com.serenity.forum.moderation;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Persistence for member suspensions and their history.
 */
public interface BanRepository extends JpaRepository<Ban, Long> {

    Optional<Ban> findFirstByUserIdAndLiftedAtIsNullOrderByCreatedAtDescIdDesc(Long userId);

    List<Ban> findByUserIdOrderByCreatedAtDesc(Long userId);

    /** Only identifiers are loaded before the sweep locks and rechecks each member. */
    @Query("select b.id from Ban b where b.liftedAt is null and b.expiresAt is not null "
            + "and b.expiresAt <= :now order by b.id")
    List<Long> findExpiredIds(@Param("now") Instant now);

    /** Fetch only the owner before locking, so the sanction itself is not cached stale. */
    @Query("select b.user.id from Ban b where b.id = :id")
    Optional<Long> findUserIdByBanId(@Param("id") long id);

    /** Newest other active ban, to keep the account suspended when one of several ends. */
    @Query("select b from Ban b where b.user.id = :userId and b.id <> :exceptId and b.liftedAt is null "
            + "and (b.expiresAt is null or b.expiresAt > :now) order by b.createdAt desc, b.id desc")
    List<Ban> findActiveForUserExcept(@Param("userId") Long userId, @Param("exceptId") Long exceptId,
            @Param("now") Instant now, Pageable pageable);

    /**
     * Sanctions still in force at the supplied instant. The expiry sweep can run
     * later, so checking only {@code liftedAt} would include elapsed bans and
     * inflate both the active book and its page count.
     */
    @Query(value = "select b from Ban b join fetch b.user join fetch b.issuedBy left join fetch b.liftedBy "
            + "where b.liftedAt is null and (b.expiresAt is null or b.expiresAt > :now) "
            + "order by b.createdAt desc, b.id desc",
            countQuery = "select count(b) from Ban b where b.liftedAt is null "
                    + "and (b.expiresAt is null or b.expiresAt > :now)")
    Page<Ban> findActiveForConsole(@Param("now") Instant now, Pageable pageable);

    /** Whole sanction history; same fetches as above. */
    @Query(value = "select b from Ban b join fetch b.user join fetch b.issuedBy left join fetch b.liftedBy "
            + "order by b.createdAt desc, b.id desc",
            countQuery = "select count(b) from Ban b")
    Page<Ban> findAllByOrderByCreatedAtDesc(Pageable pageable);

    @Query("SELECT b FROM Ban b WHERE b.user.username = :username ORDER BY b.createdAt DESC")
    List<Ban> findByUsername(@Param("username") String username);

    @Query("SELECT COUNT(b) FROM Ban b WHERE b.liftedAt IS NULL "
            + "AND (b.expiresAt IS NULL OR b.expiresAt > :now)")
    long countActive(@Param("now") Instant now);
}
