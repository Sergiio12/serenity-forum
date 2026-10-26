package com.serenity.forum.profilepost;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Persistence access for {@link ProfilePostComment} rows.
 */
public interface ProfilePostCommentRepository extends JpaRepository<ProfilePostComment, Long> {

    /** The row locked until the transaction ends, for the like toggles that move {@code like_count} (S-71). */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select e from ProfilePostComment e where e.id = :id")
    Optional<ProfilePostComment> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);

    /** Lookup by the public identifier shown in URLs. */
    Optional<ProfilePostComment> findByPublicKey(String publicKey);

    /**
     * The threaded comments of a wall post, oldest first (conversation order).
     */
    List<ProfilePostComment> findByPostIdOrderByCreatedAtAscIdAsc(Long postId);

    /**
     * The comments of a page of wall posts, oldest first, read in one query
     * so the wall does not pay one per post.
     */
    @Query("select c from ProfilePostComment c join fetch c.author where c.post.id in :postIds"
            + " order by c.createdAt asc, c.id asc")
    List<ProfilePostComment> findByPostIds(@Param("postIds") Collection<Long> postIds);

    /** Every wall comment a member wrote, oldest first, for their data export. */
    @Query("select c from ProfilePostComment c join fetch c.post p join fetch p.owner where c.author.id = :authorId "
            + "order by c.createdAt asc, c.id asc")
    List<ProfilePostComment> findAllByAuthorForExport(@Param("authorId") Long authorId, Pageable pageable);

    /**
     * Removes every comment of a post, used before deleting the post itself.
     */
    void deleteByPostId(Long postId);
}
