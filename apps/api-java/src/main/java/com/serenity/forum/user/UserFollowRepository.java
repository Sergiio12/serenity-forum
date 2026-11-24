package com.serenity.forum.user;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;


/**
 * Repository of the follow graph.
 */
public interface UserFollowRepository extends JpaRepository<UserFollow, Long> {

    boolean existsByFollowerIdAndFollowedId(Long followerId, Long followedId);

    long deleteByFollowerIdAndFollowedId(Long followerId, Long followedId);

    long countByFollowedId(Long followedId);

    long countByFollowerId(Long followerId);

    /** Who follows a member, newest first, one page at a time with the follower rows loaded (S-104). */
    @Query(value = "select f from UserFollow f join fetch f.follower where f.followed.id = :followedId "
            + "order by f.createdAt desc, f.id desc",
            countQuery = "select count(f) from UserFollow f where f.followed.id = :followedId")
    Page<UserFollow> pageFollowers(@Param("followedId") Long followedId, Pageable pageable);

    /** Whom a member follows, newest first, one page at a time with the followed rows loaded (S-104). */
    @Query(value = "select f from UserFollow f join fetch f.followed where f.follower.id = :followerId "
            + "order by f.createdAt desc, f.id desc",
            countQuery = "select count(f) from UserFollow f where f.follower.id = :followerId")
    Page<UserFollow> pageFollowing(@Param("followerId") Long followerId, Pageable pageable);
}
