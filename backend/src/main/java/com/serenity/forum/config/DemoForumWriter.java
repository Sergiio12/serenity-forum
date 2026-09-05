package com.serenity.forum.config;

import com.serenity.forum.thread.ModerateThreadRequest;
import com.serenity.forum.post.PostLikeService;
import com.serenity.forum.thread.CreateThreadRequest;
import com.serenity.forum.thread.ReplyRequest;
import com.serenity.forum.thread.ThreadAdminService;
import com.serenity.forum.thread.ThreadDetailDto;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import org.springframework.stereotype.Component;

/**
 * Facade the demo data seeder uses to build threads and interactions. It keeps the seeder
 * decoupled from the individual application services it orchestrates.
 */
@Component
public class DemoForumWriter {

    private final ThreadService threadService;
    private final ThreadAdminService threadAdminService;
    private final PostLikeService postLikeService;

    public DemoForumWriter(ThreadService threadService, ThreadAdminService threadAdminService,
            PostLikeService postLikeService) {
        this.threadService = threadService;
        this.threadAdminService = threadAdminService;
        this.postLikeService = postLikeService;
    }

    /**
     * Creates a thread with its opening message.
     */
    public ThreadDetailDto createThread(String categorySlug, String author, CreateThreadRequest request) {
        return threadService.create(categorySlug, author, request);
    }

    /**
     * Fixes a seeded thread so it appears at the top of its board.
     */
    public ThreadListItemDto pinThread(long threadId) {
        return threadAdminService.moderate(threadId, "admin", new ModerateThreadRequest(true, false));
    }

    /**
     * Adds a reply to a seeded thread.
     */
    public void reply(long threadId, String username, String content) {
        threadService.reply(threadId, username, new ReplyRequest(content));
    }

    /**
     * Makes one member like the first message of a thread.
     */
    public void likeFirstPost(long threadId, String username) {
        postLikeService.toggleLike(firstPostIdOf(threadId), username);
    }

    /**
     * Returns the identifier of the opening message of a thread.
     */
    public long firstPostIdOf(long threadId) {
        return threadService.get(threadId, null, 0, 1).posts().items().iterator().next().id();
    }
}
