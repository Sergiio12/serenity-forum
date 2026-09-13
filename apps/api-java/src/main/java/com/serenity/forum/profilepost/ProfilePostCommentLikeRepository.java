package com.serenity.forum.profilepost;

import org.springframework.data.jpa.repository.JpaRepository;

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
     * The usernames that liked a comment, oldest like first; the wall shows
     * the first ones in its "… likes this" summary.
     */
    @org.springframework.data.jpa.repository.Query(
            "select u.username from ProfilePostCommentLike l join l.user u where l.comment.id = ?1"
                    + " order by l.createdAt asc")
    List<String> findLikerUsernames(Long commentId);
}
