package com.serenity.forum.user;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/**
 * Persistence access for {@link ForumUser} entities.
 */
public interface UserRepository extends JpaRepository<ForumUser, Long> {

    /**
     * Finds a member by their unique username (case sensitive).
     */
    Optional<ForumUser> findByUsername(String username);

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
}
