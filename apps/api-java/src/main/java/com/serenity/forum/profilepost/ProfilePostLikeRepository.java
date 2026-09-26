package com.serenity.forum.profilepost;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ProfilePostLike} rows.
 */
public interface ProfilePostLikeRepository extends JpaRepository<ProfilePostLike, Long> {

    /**
     * Finds the like of a member on one profile post.
     */
    Optional<ProfilePostLike> findByPostIdAndUserId(Long postId, Long userId);

    /**
     * Removes every like of a post, used before deleting the post itself.
     */
    void deleteByPostId(Long postId);

    /**
     * The likes of a page of wall posts with their members, oldest like first:
     * the wall derives from one read both the "… likes this" summary of every
     * post and whether the viewer is among them.
     */
    @Query("select l from ProfilePostLike l join fetch l.user where l.post.id in :postIds"
            + " order by l.createdAt asc, l.id asc")
    List<ProfilePostLike> findByPostIds(@Param("postIds") Collection<Long> postIds);
}
