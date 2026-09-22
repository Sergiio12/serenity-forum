package com.serenity.forum.profilepost;

import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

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

    /**
     * The newest messages of a wall by owner id, without the page count: the
     * profile shows only the latest one as the member's status.
     */
    @Query("select p from ProfilePost p where p.owner.id = :ownerId order by p.createdAt desc, p.id desc")
    List<ProfilePost> findLatestByOwnerId(@Param("ownerId") Long ownerId, Pageable pageable);
}
