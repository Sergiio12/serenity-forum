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

    List<Ban> findByLiftedAtIsNull();

    /**
     * Sanctions in force for the ban book, with the three members each row
     * names (sanctioned, issuer, lifter) fetched in the same read.
     */
    @Query(value = "select b from Ban b join fetch b.user join fetch b.issuedBy left join fetch b.liftedBy "
            + "where b.liftedAt is null order by b.createdAt desc, b.id desc",
            countQuery = "select count(b) from Ban b where b.liftedAt is null")
    Page<Ban> findByLiftedAtIsNullOrderByCreatedAtDesc(Pageable pageable);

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
