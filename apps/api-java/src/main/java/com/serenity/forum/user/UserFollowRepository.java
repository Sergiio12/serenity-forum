package com.serenity.forum.user;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Repository of the follow graph.
 */
public interface UserFollowRepository extends JpaRepository<UserFollow, Long> {

    boolean existsByFollowerIdAndFollowedId(Long followerId, Long followedId);

    long deleteByFollowerIdAndFollowedId(Long followerId, Long followedId);

    long countByFollowedId(Long followedId);

    long countByFollowerId(Long followerId);

    List<UserFollow> findByFollowedIdOrderByCreatedAtDesc(Long followedId);

    List<UserFollow> findByFollowerIdOrderByCreatedAtDesc(Long followerId);
}
