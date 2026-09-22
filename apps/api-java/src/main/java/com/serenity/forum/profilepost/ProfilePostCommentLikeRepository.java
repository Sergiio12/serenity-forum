package com.serenity.forum.profilepost;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ProfilePostCommentLike} rows.
 */
public interface ProfilePostCommentLikeRepository extends JpaRepository<ProfilePostCommentLike, Long> {

    /**
     * Finds the like of a member on one profile post comment.
     */
    Optional<ProfilePostCommentLike> findByCommentIdAndUserId(Long commentId, Long userId);

    /**
     * Removes every like of a comment, used before deleting it or its post.
     */
    void deleteByCommentId(Long commentId);

    /**
     * The likes of many comments with their members, oldest like first: one
     * read gives every comment its "… likes this" summary and its viewer flag.
     */
    @Query("select l from ProfilePostCommentLike l join fetch l.user where l.comment.id in :commentIds"
            + " order by l.createdAt asc, l.id asc")
    List<ProfilePostCommentLike> findByCommentIds(@Param("commentIds") Collection<Long> commentIds);
}
