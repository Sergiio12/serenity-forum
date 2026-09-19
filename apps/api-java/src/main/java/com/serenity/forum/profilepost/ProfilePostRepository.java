package com.serenity.forum.profilepost;

import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Persistence access for {@link ProfilePost} wall messages.
 */
public interface ProfilePostRepository extends JpaRepository<ProfilePost, Long> {

    /** Lookup by the public identifier shown in URLs. */
    Optional<ProfilePost> findByPublicKey(String publicKey);

    /**
     * Lists the wall of a member, newest first.
     */
    Page<ProfilePost> findByOwnerUsernameOrderByCreatedAtDescIdDesc(String ownerUsername, Pageable pageable);
}
