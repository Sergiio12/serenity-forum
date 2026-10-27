package com.serenity.forum.moderation;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

/**
 * Repository of staff warnings.
 */
public interface UserWarningRepository extends JpaRepository<UserWarning, Long> {

    /** The warnings of one member, newest first, with the member and the issuer loaded. */
    @Query("select w from UserWarning w join fetch w.user join fetch w.issuedBy "
            + "where w.user.username = :username order by w.createdAt desc")
    List<UserWarning> findByUserUsernameOrderByCreatedAtDesc(@Param("username") String username);

    /** The latest warnings, newest first, with the member and the issuer loaded: one read for the console tab. */
    @Query("select w from UserWarning w join fetch w.user join fetch w.issuedBy order by w.createdAt desc, w.id desc")
    List<UserWarning> findLatest(Pageable pageable);

    @Query("SELECT COALESCE(SUM(w.points), 0) FROM UserWarning w WHERE w.user.username = :username")
    long sumPointsByUsername(@Param("username") String username);

    long countByUserUsername(String username);
}
