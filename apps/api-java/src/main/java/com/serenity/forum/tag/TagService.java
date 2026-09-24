package com.serenity.forum.tag;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Tag use cases: attaching keywords to threads, the popular-tags cloud and
 * the tag listings.
 */
@Service
public class TagService {

    /**
     * A thread can wear at most this many tags, like XenForo's default limit.
     */
    static final int MAX_TAGS_PER_THREAD = 5;

    static final int MAX_TAG_LENGTH = 30;

    private final TagRepository tags;
    private final ThreadTagRepository threadTags;
    private final AuditService audit;
    private final TagWatchService tagWatches;

    public TagService(TagRepository tags, ThreadTagRepository threadTags, AuditService audit,
            TagWatchService tagWatches) {
        this.tagWatches = tagWatches;
        this.tags = tags;
        this.threadTags = threadTags;
        this.audit = audit;
    }

    /**
     * Replaces the tags of a thread with a normalized set from raw input.
     */
    @Transactional
    public List<TagDto> attach(ForumThread thread, List<String> rawTags) {
        return attach(thread, rawTags, null);
    }

    /**
     * Same, naming who tagged the thread so the watchers of the tags added
     * get their notification (none when {@code actor} is null: the seed).
     */
    @Transactional
    public List<TagDto> attach(ForumThread thread, List<String> rawTags, ForumUser actor) {
        List<ParsedTag> parsed = parse(rawTags);
        List<ThreadTag> current = threadTags.findByThreadIdOrderByTagTitleAsc(thread.getId());

        Map<String, Tag> wanted = resolveTags(parsed);
        List<ThreadTag> kept = current.stream().filter(link -> wanted.containsKey(link.getTag().getSlug())).toList();
        List<ThreadTag> removed = current.stream()
                .filter(link -> !wanted.containsKey(link.getTag().getSlug()))
                .toList();
        // Links must go before their tags so the foreign key stays satisfied.
        removed.forEach(threadTags::delete);
        threadTags.flush();
        removed.forEach(link -> releaseTag(link.getTag()));
        List<Tag> added = new ArrayList<>();
        for (Tag tag : wanted.values()) {
            boolean alreadyLinked = kept.stream().anyMatch(link -> link.getTag().getSlug().equals(tag.getSlug()));
            if (!alreadyLinked) {
                tag.setUseCount(tag.getUseCount() + 1);
                ThreadTag link = new ThreadTag();
                link.setThread(thread);
                link.setTag(tag);
                threadTags.save(link);
                added.add(tag);
            }
        }
        // A thread still held in the quarantine is not public yet: its tag
        // watchers hear about it when the staff approves it (ReplyPublisher).
        if (actor != null && !thread.isAwaitingReview()) {
            tagWatches.notifyTaggedThread(thread, actor, added);
        }
        return tagsOf(thread);
    }

    /**
     * Normalizes raw input: trims, dedupes, caps the count and the length.
     */
    private List<ParsedTag> parse(List<String> rawTags) {
        if (rawTags == null || rawTags.isEmpty()) {
            return List.of();
        }
        Map<String, ParsedTag> unique = new LinkedHashMap<>();
        for (String raw : rawTags) {
            if (raw == null || raw.isBlank()) {
                continue;
            }
            String title = raw.trim();
            if (title.length() > MAX_TAG_LENGTH) {
                throw new BadRequestException("La etiqueta «" + title + "» supera los " + MAX_TAG_LENGTH
                        + " caracteres permitidos.");
            }
            if (unique.size() >= MAX_TAGS_PER_THREAD) {
                throw new BadRequestException("Un hilo admite como máximo " + MAX_TAGS_PER_THREAD + " etiquetas.");
            }
            String slug = slugOf(title);
            if (slug.isBlank() || unique.containsKey(slug)) {
                continue;
            }
            unique.put(slug, new ParsedTag(slug, title));
        }
        return List.copyOf(unique.values());
    }

    private Map<String, Tag> resolveTags(List<ParsedTag> parsed) {
        Map<String, Tag> resolved = new LinkedHashMap<>();
        for (ParsedTag candidate : parsed) {
            Tag tag = tags.findBySlug(candidate.slug()).orElseGet(() -> {
                Tag fresh = new Tag();
                fresh.setSlug(candidate.slug());
                fresh.setTitle(candidate.title());
                return tags.save(fresh);
            });
            resolved.put(tag.getSlug(), tag);
        }
        return resolved;
    }

    /**
     * Drops one use of a tag, pruning it entirely when it is no longer used.
     */
    private void releaseTag(Tag tag) {
        if (tag.getUseCount() <= 1) {
            tags.delete(tag);
            return;
        }
        tag.setUseCount(tag.getUseCount() - 1);
        tags.save(tag);
    }

    /**
     * Builds the URL slug of a tag from its display title.
     */
    static String slugOf(String title) {
        return title.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\d]+", "-").replaceAll("^-+|-+$", "");
    }

    /**
     * The tags of a single thread.
     */
    @Transactional(readOnly = true)
    public List<TagDto> tagsOf(ForumThread thread) {
        return threadTags.findByThreadIdOrderByTagTitleAsc(thread.getId()).stream()
                .map(link -> TagDto.from(link.getTag()))
                .toList();
    }

    /**
     * Batched tag lookup for a page of threads, keyed by thread id.
     */
    @Transactional(readOnly = true)
    public Map<Long, List<TagDto>> tagsForThreads(Collection<ForumThread> threads) {
        if (threads.isEmpty()) {
            return Map.of();
        }
        return threadTags.findByThreadIn(threads).stream()
                .collect(Collectors.groupingBy(link -> link.getThread().getId(),
                        Collectors.mapping(link -> TagDto.from(link.getTag()), Collectors.toList())));
    }

    /**
     * The most used tags, for the cloud widget.
     */
    @Transactional(readOnly = true)
    public List<TagDto> cloud(int limit) {
        return tags.findAllByOrderByUseCountDescTitleAsc(Pagination.firstRows(limit)).stream()
                .map(TagDto::from)
                .toList();
    }

    /**
     * Suggests tags whose title contains the given text, for autocomplete.
     */
    @Transactional(readOnly = true)
    public List<TagDto> search(String query, int limit) {
        if (query == null || query.isBlank()) {
            return cloud(limit);
        }
        return tags.findByTitleContainingIgnoreCaseOrderByUseCountDesc(query.trim(), Pagination.firstRows(limit))
                .stream()
                .map(TagDto::from)
                .toList();
    }

    /**
     * One tag by its slug, for tag pages.
     */
    @Transactional(readOnly = true)
    public TagDto bySlug(String slug) {
        return TagDto.from(tags.findBySlug(slug).orElseThrow(() -> new NotFoundException("Etiqueta", slug)));
    }

    /**
     * Renames a tag, keeping its slug so existing links keep working.
     * Staff only.
     */
    @Transactional
    public TagDto rename(String slug, String newTitle, ForumUser actor) {
        if (!actor.isStaff()) {
            throw new ForbiddenException("Solo el equipo puede renombrar etiquetas.");
        }
        Tag tag = tags.findBySlug(slug).orElseThrow(() -> new NotFoundException("Etiqueta", slug));
        String title = newTitle.trim();
        if (title.length() > MAX_TAG_LENGTH) {
            throw new BadRequestException("El título supera los " + MAX_TAG_LENGTH + " caracteres permitidos.");
        }
        String previous = tag.getTitle();
        tag.setTitle(title);
        TagDto saved = TagDto.from(tags.save(tag));
        audit.record(actor.getUsername(), "tag_renamed",
                "«" + previous + "» → «" + title + "» (slug=" + slug + ")");
        return saved;
    }

    /**
     * A parsed tag: its slug and the title the member typed.
     */
    private record ParsedTag(String slug, String title) {
    }
}
