package com.serenity.forum.thread;

import com.serenity.forum.common.RowLocks;
import com.serenity.forum.mention.MentionService;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostService;
import com.serenity.forum.safety.SafetySignalService;
import com.serenity.forum.tag.TagWatchService;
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
    private final RowLocks rowLocks;
    private final TrophyService trophies;
    private final WatchService watches;
    private final MentionService mentions;
    private final TagWatchService tagWatches;
    private final SafetySignalService safety;

    public ReplyPublisher(PostService posts, TrophyService trophies, WatchService watches, MentionService mentions,
            TagWatchService tagWatches, SafetySignalService safety, RowLocks rowLocks) {
        this.posts = posts;
        this.rowLocks = rowLocks;
        this.trophies = trophies;
        this.watches = watches;
        this.mentions = mentions;
        this.tagWatches = tagWatches;
        this.safety = safety;
    }

    /**
     * Publishes a reply. A message the community can read moves every counter
     * and notification at once; a message held in the quarantine moves none of
     * them —the thread keeps its place, the board does not light up as unread,
     * the watchers are not told about a reply they cannot open— and gets all of
     * it in {@link #release(Post)} when the staff approves it.
     */
    @Transactional
    public PostDto publishReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        Post post = posts.createReply(thread, author, content, sensitiveContent, true);
        if (!post.isQuarantined()) {
            countReply(thread, post, author);
        }
        // The safety lexicon reads every message, held or not: a person asking
        // for help from the quarantine is still asking for help.
        boolean support = safety.screenPost(post, thread, null);
        PostDto dto = posts.toDto(post, author);
        return support ? dto.withSupportOffered() : dto;
    }

    /**
     * Publishes the opening message of a new thread with its notifications
     * and the author counters.
     */
    @Transactional
    public boolean publishFirstPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        return publishFirstPost(thread, author, content, sensitiveContent, true);
    }

    /**
     * Opening message with an explicit quarantine decision (demo seed). While
     * the opening waits for the staff the thread waits with it: unlisted, and
     * open to its author and the staff only.
     *
     * @return whether the author should be offered the support resources: the
     *         opening message and the title were read by the safety lexicon.
     *         The seed is never screened, so it never gets the card.
     */
    @Transactional
    public boolean publishFirstPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean quarantine) {
        Post post = posts.createStarterPost(thread, author, content, sensitiveContent, quarantine);
        thread.setLastPostAt(post.getCreatedAt());
        thread.setAwaitingReview(post.isQuarantined());
        if (!post.isQuarantined()) {
            countAuthored(author, post);
        }
        return quarantine && safety.screenPost(post, thread, thread.getTitle());
    }

    /**
     * Gives a message just approved from the quarantine everything it was
     * denied on arrival: the thread counter (or the thread itself, when the
     * message opened it), the author counter and trophies, and the
     * notifications of the watchers and of the members it mentions.
     */
    @Transactional
    public void release(Post post) {
        ForumThread thread = post.getThread();
        ForumUser author = post.getAuthor();
        // Thread and author counters are read-modify-write: lock their rows first (S-71).
        rowLocks.lock(thread, author);
        if (thread.isAwaitingReview()) {
            thread.setAwaitingReview(false);
            countAuthored(author, post);
            tagWatches.notifyTaggedThread(thread, author);
            return;
        }
        countReply(thread, post, author);
    }

    private void countReply(ForumThread thread, Post post, ForumUser author) {
        thread.setReplyCount(thread.getReplyCount() + 1);
        // An approval may come after newer replies: the stamp never moves back.
        if (post.getCreatedAt().isAfter(thread.getLastPostAt())) {
            thread.setLastPostAt(post.getCreatedAt());
        }
        countAuthored(author, post);
        watches.notifyActivity(thread, author, post.getId());
    }

    private void countAuthored(ForumUser author, Post post) {
        author.setPostCount(author.getPostCount() + 1);
        trophies.awardNewTrophies(author);
        mentions.notifyMentions(post.getContent(), author, post.getThread().getId(), post.getId(),
                post.getThread().getTitle());
    }

    /**
     * Reply of the demo seed: never quarantined.
     */
    @Transactional
    public PostDto publishSeedReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        Post post = posts.createReply(thread, author, content, sensitiveContent, false);
        countReply(thread, post, author);
        return posts.toDto(post, author);
    }
}
