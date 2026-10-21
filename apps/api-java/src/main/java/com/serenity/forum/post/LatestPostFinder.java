package com.serenity.forum.post;

import com.serenity.forum.thread.ForumThread;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Finds the message a listing shows as the "latest reply" of a thread: its
 * newest message that the community can see, so neither a deleted message nor
 * one still held in the quarantine is named as the last word of a discussion.
 *
 * <p>Everybody gets the same answer —the index and the board listings are
 * public and cached by ETag—, which is why the staff, who see the quarantine
 * in place, do not get a different latest reply here.</p>
 */
@Component
public class LatestPostFinder {

    private final PostRepository posts;

    public LatestPostFinder(PostRepository posts) {
        this.posts = posts;
    }

    /**
     * The latest visible message of one thread, if any is visible.
     */
    @Transactional(readOnly = true)
    public Optional<Post> latestVisibleOf(ForumThread thread) {
        return latestVisibleByThread(List.of(thread)).values().stream().findFirst();
    }

    /**
     * One query for a whole listing: the latest visible message of every given
     * thread, keyed by thread id. Threads with nothing visible are absent.
     */
    @Transactional(readOnly = true)
    public Map<Long, Post> latestVisibleByThread(Collection<ForumThread> threads) {
        if (threads.isEmpty()) {
            return Map.of();
        }
        List<Long> ids = threads.stream().map(ForumThread::getId).toList();
        Map<Long, Post> latest = new HashMap<>();
        for (Post post : posts.findLatestVisibleByThreadIds(ids)) {
            latest.merge(post.getThread().getId(), post, (kept, other) -> kept.getId() > other.getId() ? kept : other);
        }
        return latest;
    }

    /**
     * One query for a whole listing: the opening message of every given
     * thread that a listing may preview, keyed by thread id. Openings in the
     * quarantine, deleted or marked as sensitive content are absent.
     */
    @Transactional(readOnly = true)
    public Map<Long, Post> previewableOpeningsByThread(Collection<ForumThread> threads) {
        if (threads.isEmpty()) {
            return Map.of();
        }
        List<Long> ids = threads.stream().map(ForumThread::getId).toList();
        Map<Long, Post> openings = new HashMap<>();
        for (Post post : posts.findPreviewableOpeningsByThreadIds(ids)) {
            openings.put(post.getThread().getId(), post);
        }
        return openings;
    }
}
