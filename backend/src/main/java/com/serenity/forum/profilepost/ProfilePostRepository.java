package com.serenity.forum.profilepost;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Persistence access for {@link ProfilePost} wall messages.
 */
public interface ProfilePostRepository extends JpaRepository<ProfilePost, Long> {

    /**
     * Lists the wall of a member, newest first.
     */
    Page<ProfilePost> findByOwnerUsernameOrderByCreatedAtDescIdDesc(String ownerUsername, Pageable pageable);
}
