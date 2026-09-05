package com.serenity.forum.watch;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;

/**
 * Persistence access for {@link ThreadWatch} entities.
 */
public interface ThreadWatchRepository extends JpaRepository<ThreadWatch, Long> {

    /**
     * Loads the watch relationship of a member over a thread, if any.
     */
    Optional<ThreadWatch> findByThreadIdAndUserId(Long threadId, Long userId);

    /**
     * Checks whether a member watches a thread.
     */
    boolean existsByThreadIdAndUserId(Long threadId, Long userId);

    /**
     * Lists the threads watched by a member, latest activity first.
     */
    @Query("select w from ThreadWatch w join fetch w.thread where w.user.id = :userId "
            + "order by w.thread.lastPostAt desc")
    Page<ThreadWatch> findByUserId(Long userId, Pageable pageable);

    /**
     * Lists the watchers of a thread, oldest first, capped by the caller.
     */
    Page<ThreadWatch> findByThreadId(Long threadId, Pageable pageable);

    /**
     * Deletes every watch of a thread, used when the thread is removed.
     */
    @Modifying
    @Query("delete from ThreadWatch w where w.thread.id = :threadId")
    void deleteByThreadId(Long threadId);
}
