package com.serenity.forum.tag;

import com.serenity.forum.thread.ForumThread;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

/**
 * Data access for the thread-to-tag links.
 */
public interface ThreadTagRepository extends JpaRepository<ThreadTag, Long> {

    List<ThreadTag> findByThreadIdOrderByTagTitleAsc(Long threadId);

    @Query("select tt from ThreadTag tt where tt.thread in :threads")
    List<ThreadTag> findByThreadIn(@Param("threads") Collection<ForumThread> threads);

    @Query("select tt from ThreadTag tt where tt.tag.slug = :slug and tt.thread.deleted = false "
            + "order by tt.thread.lastPostAt desc")
    Page<ThreadTag> pageByTagSlug(@Param("slug") String slug, Pageable pageable);

    void deleteByThreadId(Long threadId);
}
