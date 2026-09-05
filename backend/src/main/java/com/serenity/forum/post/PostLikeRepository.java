package com.serenity.forum.post;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

/**
 * Persistence access for {@link PostLike} entities.
 */
public interface PostLikeRepository extends JpaRepository<PostLike, Long> {

    /**
     * Checks whether a member already liked a message.
     */
    boolean existsByPostIdAndUserId(Long postId, Long userId);

    /**
     * Deletes every like received by a message, used when the message is removed.
     */
    @Modifying
    @Query("delete from PostLike l where l.post.id = :postId")
    void deleteByPostId(Long postId);

    /**
     * Deletes every like received by the messages of a thread, used when the thread is removed.
     */
    @Modifying
    @Query("delete from PostLike l where l.post.thread.id = :threadId")
    void deleteByThreadId(Long threadId);
}
