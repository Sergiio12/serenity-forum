package com.serenity.forum.profilepost;

import org.springframework.data.jpa.repository.JpaRepository;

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
     * The usernames that liked a post, oldest like first; the wall shows the
     * first ones in its "… likes this" summary.
     */
    @org.springframework.data.jpa.repository.Query(
            "select u.username from ProfilePostLike l join l.user u where l.post.id = ?1 order by l.createdAt asc")
    java.util.List<String> findLikerUsernames(Long postId);
}
