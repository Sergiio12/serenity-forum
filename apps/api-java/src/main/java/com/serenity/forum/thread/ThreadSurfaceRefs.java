package com.serenity.forum.thread;

import com.serenity.forum.post.PostRefs;
import org.springframework.stereotype.Component;

/**
 * Path reference resolution for the thread surface: the thread itself plus
 * the posts referenced by its actions (best answer). Bundled so the thread
 * controller stays inside the constructor parameter budget.
 */
@Component
public class ThreadSurfaceRefs {

    private final ThreadRefs threads;
    private final PostRefs posts;

    public ThreadSurfaceRefs(ThreadRefs threads, PostRefs posts) {
        this.threads = threads;
        this.posts = posts;
    }

    /** Internal id of the thread named by the path variable. */
    public Long threadIdOf(String ref) {
        return threads.idOf(ref);
    }

    /** Internal id of the post named by the path variable. */
    public Long postIdOf(String ref) {
        return posts.idOf(ref);
    }
}
