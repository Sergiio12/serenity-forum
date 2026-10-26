package com.serenity.forum.thread;

import com.serenity.forum.automod.WordFilterService;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.post.LatestPostFinder;
import com.serenity.forum.post.Post;
import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.prefix.ThreadPrefix;
import com.serenity.forum.prefix.ThreadPrefixService;
import com.serenity.forum.tag.TagDto;
import com.serenity.forum.tag.TagService;
import com.serenity.forum.user.ForumUser;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * Everything a thread can wear in a listing: its prefix, its tags and the
 * latest message the community can read. One place so the thread use cases
 * stay focused on conversation concerns.
 */
@Component
public class ThreadMetadata {

    private final TagService tags;
    private final ThreadPrefixService prefixes;
    private final LatestPostFinder latestPosts;
    private final WordFilterService wordFilters;

    public ThreadMetadata(TagService tags, ThreadPrefixService prefixes, LatestPostFinder latestPosts,
            WordFilterService wordFilters) {
        this.tags = tags;
        this.prefixes = prefixes;
        this.latestPosts = latestPosts;
        this.wordFilters = wordFilters;
    }

    /**
     * The latest visible message of a thread, if any is visible.
     */
    @Transactional(readOnly = true)
    public Optional<Post> latestVisibleOf(ForumThread thread) {
        return latestPosts.latestVisibleOf(thread);
    }

    /**
     * Batched latest visible message of a listing, keyed by thread id.
     */
    @Transactional(readOnly = true)
    public Map<Long, Post> latestVisibleByThread(List<ForumThread> threads) {
        return latestPosts.latestVisibleByThread(threads);
    }

    /**
     * Batched previewable opening message of a listing, keyed by thread id.
     */
    @Transactional(readOnly = true)
    public Map<Long, Post> previewableOpeningsByThread(List<ForumThread> threads) {
        return latestPosts.previewableOpeningsByThread(threads);
    }

    /**
     * Resolves a prefix key coming from a request; blank clears the prefix.
     */
    public ThreadPrefix resolvePrefix(String key) {
        return prefixes.resolve(key);
    }

    /**
     * The public shape of the prefix of a thread, or null.
     */
    public PrefixDto prefixOf(ForumThread thread) {
        return thread.getPrefix() == null ? null : PrefixDto.from(thread.getPrefix());
    }

    /**
     * The tags of a single thread.
     */
    @Transactional(readOnly = true)
    public List<TagDto> tagsOf(ForumThread thread) {
        return tags.tagsOf(thread);
    }

    /**
     * Batched tag lookup for a list of threads, keyed by thread id.
     */
    @Transactional(readOnly = true)
    public Map<Long, List<TagDto>> tagsForThreads(List<ForumThread> threads) {
        return tags.tagsForThreads(threads);
    }

    /**
     * Replaces the tags of a thread from normalized raw input.
     */
    @Transactional
    public List<TagDto> attachTags(ForumThread thread, List<String> rawTags) {
        return tags.attach(thread, rawTags);
    }

    /**
     * Same, naming who tagged the thread so watchers of the added tags hear
     * about it. A member can coin a new tag, and a tag is a public page and a
     * notification to its watchers: the names go through the word filter as a
     * message would (S-84).
     */
    @Transactional
    public List<TagDto> attachTags(ForumThread thread, List<String> rawTags, ForumUser actor) {
        if (rawTags != null && !rawTags.isEmpty()) {
            wordFilters.refuseIfMatched(String.join("\n", rawTags.stream().filter(Objects::nonNull).toList()), actor,
                    MessageKey.of("las etiquetas"));
        }
        return tags.attach(thread, rawTags, actor);
    }
}
