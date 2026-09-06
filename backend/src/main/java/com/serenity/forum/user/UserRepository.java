package com.serenity.forum.user;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ForumUser} entities.
 */
public interface UserRepository extends JpaRepository<ForumUser, Long> {

    java.util.List<ForumUser> findByBirthDateIsNotNull();

    /**
     * Finds a member by their unique username (case sensitive).
     */
    Optional<ForumUser> findByUsername(String username);

    List<ForumUser> findByUsernameIn(List<String> usernames);

    /**
     * Finds a member by username or email, used for logins.
     */
    Optional<ForumUser> findByUsernameIgnoreCaseOrEmailIgnoreCase(String username, String email);

    /**
     * Checks whether a username is already taken.
     */
    boolean existsByUsernameIgnoreCase(String username);

    /**
     * Checks whether an email is already registered.
     */
    boolean existsByEmailIgnoreCase(String email);

    /**
     * Searches members by username, case insensitive.
     */
    Page<ForumUser> findByUsernameContainingIgnoreCase(String query, Pageable pageable);

    /**
     * Counts currently suspended accounts, used by the moderation dashboard.
     */
    long countByBannedTrue();

    /**
     * Counts accounts under an active silence at the given instant.
     */
    long countByMutedUntilAfter(Instant instant);

    /**
     * Counts the members with strictly more trophy points than the given amount,
     * used to compute ranking positions.
     */
    long countByTrophyPointsGreaterThan(int points);

    /**
     * Members seen inside the online window, newest activity first.
     */
    List<ForumUser> findByLastSeenAtAfterOrderByLastSeenAtDesc(Instant instant, Pageable pageable);
}
