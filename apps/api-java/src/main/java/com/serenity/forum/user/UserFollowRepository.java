package com.serenity.forum.user;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

/**
 * Repository of the follow graph.
 */
public interface UserFollowRepository extends JpaRepository<UserFollow, Long> {

    boolean existsByFollowerIdAndFollowedId(Long followerId, Long followedId);

    long deleteByFollowerIdAndFollowedId(Long followerId, Long followedId);

    long countByFollowedId(Long followedId);

    long countByFollowerId(Long followerId);

    /** Who follows a member, newest first, with the follower rows loaded. */
    @Query("select f from UserFollow f join fetch f.follower where f.followed.id = :followedId "
            + "order by f.createdAt desc")
    List<UserFollow> findByFollowedIdOrderByCreatedAtDesc(@Param("followedId") Long followedId);

    /** Whom a member follows, newest first, with the followed rows loaded. */
    @Query("select f from UserFollow f join fetch f.followed where f.follower.id = :followerId "
            + "order by f.createdAt desc")
    List<UserFollow> findByFollowerIdOrderByCreatedAtDesc(@Param("followerId") Long followerId);
}
