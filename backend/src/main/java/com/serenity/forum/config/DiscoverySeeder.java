package com.serenity.forum.config;

import com.serenity.forum.edithistory.EditHistoryService;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.prefix.ThreadPrefixService;
import com.serenity.forum.tag.TagService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Seeds the discovery features over demo content: prefixes, tags and one
 * realistic edit-history revision.
 */
@Component
public class DiscoverySeeder {

    private final ThreadService threads;
    private final TagService tags;
    private final ThreadPrefixService prefixes;
    private final PostRepository posts;
    private final UserRepository users;
    private final EditHistoryService editHistory;

    public DiscoverySeeder(ThreadService threads, TagService tags, ThreadPrefixService prefixes,
            PostRepository posts, UserRepository users, EditHistoryService editHistory) {
        this.threads = threads;
        this.tags = tags;
        this.prefixes = prefixes;
        this.posts = posts;
        this.users = users;
        this.editHistory = editHistory;
    }

    /**
     * Dresses a seeded thread with its prefix and tags.
     */
    @Transactional
    public void dress(long threadId, String prefixKey, List<String> tags) {
        ForumThread thread = threads.requireThread(threadId);
        thread.setPrefix(prefixes.resolve(prefixKey));
        this.tags.attach(thread, tags);
    }

    /**
     * Simulates that a member edited the opening message of a thread for the
     * given reason, leaving a revision in the edit history.
     */
    @Transactional
    public void edit(long threadId, String editorUsername, String newContent, String reason) {
        var post = posts.findWithRelationsById(firstPostIdOf(threadId)).orElseThrow();
        var editor = users.findByUsername(editorUsername).orElseThrow();
        editHistory.recordPreviousContent(post, editor, reason);
        post.setContent(newContent);
    }

    private long firstPostIdOf(long threadId) {
        return threads.get(threadId, null, 0, 1).posts().items().iterator().next().id();
    }
}
