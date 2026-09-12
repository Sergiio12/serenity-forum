package com.serenity.forum.thread;

import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.prefix.ThreadPrefix;
import com.serenity.forum.prefix.ThreadPrefixService;
import com.serenity.forum.tag.TagDto;
import com.serenity.forum.tag.TagService;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * Everything a thread can wear: its prefix and its tags. One place so the
 * thread use cases stay focused on conversation concerns.
 */
@Component
public class ThreadMetadata {

    private final TagService tags;
    private final ThreadPrefixService prefixes;

    public ThreadMetadata(TagService tags, ThreadPrefixService prefixes) {
        this.tags = tags;
        this.prefixes = prefixes;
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
}
