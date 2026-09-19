package com.serenity.forum.profilepost;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Persistence access for {@link ProfilePostComment} rows.
 */
public interface ProfilePostCommentRepository extends JpaRepository<ProfilePostComment, Long> {

    /** Lookup by the public identifier shown in URLs. */
    Optional<ProfilePostComment> findByPublicKey(String publicKey);

    /**
     * The threaded comments of a wall post, oldest first (conversation order).
     */
    List<ProfilePostComment> findByPostIdOrderByCreatedAtAscIdAsc(Long postId);

    /**
     * Removes every comment of a post, used before deleting the post itself.
     */
    void deleteByPostId(Long postId);
}
