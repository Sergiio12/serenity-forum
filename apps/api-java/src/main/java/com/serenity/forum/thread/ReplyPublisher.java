package com.serenity.forum.thread;

import com.serenity.forum.mention.MentionService;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostService;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.watch.WatchService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;


/**
 * Publishes a message with all its side effects: counters, trophies, watch
 * notifications and mentions. Extracted from the thread use cases so the
 * conversation flow stays readable.
 */
@Component
public class ReplyPublisher {

    private final PostService posts;
    private final TrophyService trophies;
    private final WatchService watches;
    private final MentionService mentions;

    public ReplyPublisher(PostService posts, TrophyService trophies, WatchService watches, MentionService mentions) {
        this.posts = posts;
        this.trophies = trophies;
        this.watches = watches;
        this.mentions = mentions;
    }

    /**
     * Publishes a reply updating thread and author counters, trophies and
     * notifications.
     */
    @Transactional
    public PostDto publishReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        Post post = posts.createReply(thread, author, content, sensitiveContent, true);
        thread.setReplyCount(thread.getReplyCount() + 1);
        // A held reply is not activity anybody can read yet: the thread keeps
        // its place and the board does not light up as unread. The stamp moves
        // when the staff approves the message.
        if (!post.isQuarantined()) {
            thread.setLastPostAt(post.getCreatedAt());
        }
        author.setPostCount(author.getPostCount() + 1);
        trophies.awardNewTrophies(author);
        watches.notifyActivity(thread, author, post.getId());
        mentions.notifyMentions(content, author, thread.getId(), post.getId(), thread.getTitle());
        return posts.toDto(post, author);
    }

    /**
     * Publishes the opening message of a new thread with its notifications
     * and the author counters.
     */
    @Transactional
    public void publishFirstPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        publishFirstPost(thread, author, content, sensitiveContent, true);
    }

    /** Opening message with an explicit quarantine decision (demo seed). */
    @Transactional
    public void publishFirstPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean quarantine) {
        Post post = posts.createStarterPost(thread, author, content, sensitiveContent, quarantine);
        thread.setLastPostAt(post.getCreatedAt());
        author.setPostCount(author.getPostCount() + 1);
        trophies.awardNewTrophies(author);
        mentions.notifyMentions(content, author, thread.getId(), post.getId(), thread.getTitle());
    }

    /**
     * Reply of the demo seed: never quarantined.
     */
    @Transactional
    public PostDto publishSeedReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        Post post = posts.createReply(thread, author, content, sensitiveContent, false);
        thread.setReplyCount(thread.getReplyCount() + 1);
        thread.setLastPostAt(post.getCreatedAt());
        author.setPostCount(author.getPostCount() + 1);
        trophies.awardNewTrophies(author);
        watches.notifyActivity(thread, author, post.getId());
        mentions.notifyMentions(content, author, thread.getId(), post.getId(), thread.getTitle());
        return posts.toDto(post, author);
    }
}
