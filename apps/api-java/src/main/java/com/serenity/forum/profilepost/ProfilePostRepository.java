package com.serenity.forum.profilepost;

import java.util.Collection;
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

    /** The row locked until the transaction ends, for the like toggles that move {@code like_count} (S-71). */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from ProfilePost e where e.id = :id")
    Optional<ProfilePost> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);

    /** Lookup by the public identifier shown in URLs. */
    Optional<ProfilePost> findByPublicKey(String publicKey);

    /**
     * Wall posts of a set of identifiers with owner and author fetched, for
     * the report queue; deleted ones are simply absent.
     */
    @Query("select p from ProfilePost p join fetch p.owner join fetch p.author where p.id in :ids")
    List<ProfilePost> findWithRelationsByIdIn(@Param("ids") Collection<Long> ids);

    /**
     * Lists the wall of a member, newest first, with the authors fetched in the
     * same statement: the eager author of each row would otherwise be read one
     * by one for every distinct member on the page.
     */
    @Query(value = "select p from ProfilePost p join fetch p.author where p.owner.username = :owner"
            + " order by p.createdAt desc, p.id desc",
            countQuery = "select count(p.id) from ProfilePost p where p.owner.username = :owner")
    Page<ProfilePost> findWallOf(@Param("owner") String ownerUsername, Pageable pageable);

    /** Every wall post a member wrote (on any wall), oldest first, for their data export. */
    @Query("select p from ProfilePost p join fetch p.owner where p.author.id = :authorId "
            + "order by p.createdAt asc, p.id asc")
    List<ProfilePost> findAllByAuthorForExport(@Param("authorId") Long authorId, Pageable pageable);

    /**
     * The newest messages a member wrote on their own wall, without the page
     * count: the profile shows only the latest one as the member's status.
     * Posts written by visitors are excluded on purpose — a greeting left by
     * somebody else must never read as the member's own words in the hero.
     */
    @Query("select p from ProfilePost p where p.owner.id = :ownerId and p.author.id = :ownerId"
            + " order by p.createdAt desc, p.id desc")
    List<ProfilePost> findLatestOwnStatus(@Param("ownerId") Long ownerId, Pageable pageable);
}
