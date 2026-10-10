package com.serenity.forum.watch;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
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
     * Lists the threads watched by a member, latest activity first.
     */
    @Query("select w from ThreadWatch w join fetch w.thread where w.user.id = :userId "
            + "order by w.thread.lastPostAt desc")
    Page<ThreadWatch> findByUserId(Long userId, Pageable pageable);

    /** Watches of one member with the thread loaded, newest first (data export). */
    @Query("select w from ThreadWatch w join fetch w.thread where w.user.id = :userId order by w.createdAt desc")
    List<ThreadWatch> findByUserIdForExport(@Param("userId") Long userId, Pageable pageable);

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
