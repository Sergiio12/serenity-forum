package com.serenity.forum.post;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Persistence access for independent thanks on messages. */
public interface PostThanksRepository extends JpaRepository<PostThanks, Long> {

    /** Finds whether one member thanked one message. */
    Optional<PostThanks> findByPostIdAndUserId(Long postId, Long userId);

    /** Thanks one member gave, newest first, with post and thread loaded (data export). */
    @Query("select t from PostThanks t join fetch t.post p join fetch p.thread "
            + "where t.user.id = :userId order by t.createdAt desc")
    List<PostThanks> findByUserIdForExport(@Param("userId") Long userId, Pageable pageable);

    /** Removes one member's thanks when the same button is pressed again. */
    @Modifying
    @Query("delete from PostThanks t where t.post.id = :postId and t.user.id = :userId")
    void deleteByPostIdAndUserId(@Param("postId") Long postId, @Param("userId") Long userId);

    /**
     * Loads a member's thanks for all messages in one rendered page, avoiding
     * one query per post.
     */
    List<PostThanks> findByPostIdInAndUserId(Collection<Long> postIds, Long userId);
}
