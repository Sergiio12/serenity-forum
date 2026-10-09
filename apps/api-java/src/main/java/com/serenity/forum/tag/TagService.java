package com.serenity.forum.tag;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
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
    private final TagAliasRepository aliases;
    private final ThreadTagRepository threadTags;
    private final TagWatchRepository watches;
    private final TagWatchService tagWatches;
    private final AuditService audit;

    public TagService(TagRepository tags, TagAliasRepository aliases, ThreadTagRepository threadTags,
            TagWatchRepository watches, TagWatchService tagWatches, AuditService audit) {
        this.tags = tags;
        this.aliases = aliases;
        this.threadTags = threadTags;
        this.watches = watches;
        this.tagWatches = tagWatches;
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
            Tag tag = tags.findBySlug(candidate.slug())
                    .orElseGet(() -> aliases.findBySlug(candidate.slug()).map(TagAlias::getTag).orElseGet(() -> {
                        Tag fresh = new Tag();
                        fresh.setSlug(candidate.slug());
                        fresh.setTitle(candidate.title());
                        return tags.save(fresh);
                    }));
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
        int max = Pagination.firstRows(limit).getPageSize();
        Map<Long, Tag> matches = new LinkedHashMap<>();
        tags.findByTitleContainingIgnoreCaseOrderByUseCountDesc(query.trim(), Pagination.firstRows(max))
                .forEach(tag -> matches.put(tag.getId(), tag));
        aliases.findBySlugContainingIgnoreCaseOrderBySlugAsc(query.trim(), Pagination.firstRows(max))
                .forEach(alias -> matches.putIfAbsent(alias.getTag().getId(), alias.getTag()));
        return matches.values().stream().limit(max).map(TagDto::from).toList();
    }

    /**
     * One tag by its slug, for tag pages.
     */
    @Transactional(readOnly = true)
    public TagDto bySlug(String slug) {
        return TagDto.from(requireTag(slug));
    }

    /** Resolves an alias to the canonical slug used by thread-tag queries. */
    @Transactional(readOnly = true)
    public String canonicalSlug(String slug) {
        return requireTag(slug).getSlug();
    }

    /** Lists canonical tags and their aliases for the staff console. */
    @Transactional(readOnly = true)
    public List<TagManagementDto> managed(String query, ForumUser actor) {
        requireStaff(actor);
        String pattern = query == null ? "" : query.trim();
        List<Tag> candidates = pattern.isBlank()
                ? tags.findAllByOrderByUseCountDescTitleAsc(Pagination.firstRows(100))
                : tags.findByTitleContainingIgnoreCaseOrderByUseCountDesc(pattern, Pagination.firstRows(100));
        Map<Long, Tag> matches = new LinkedHashMap<>();
        candidates.forEach(tag -> matches.put(tag.getId(), tag));
        if (!pattern.isBlank()) {
            aliases.findBySlugContainingIgnoreCaseOrderBySlugAsc(pattern, Pagination.firstRows(100))
                    .forEach(alias -> matches.putIfAbsent(alias.getTag().getId(), alias.getTag()));
        }
        return matches.values().stream().limit(100).map(this::toManagement).toList();
    }

    /** Adds an idempotent synonym that resolves to one canonical tag. */
    @Transactional
    public TagManagementDto addAlias(String slug, String rawAlias, ForumUser actor) {
        requireStaff(actor);
        Tag tag = requireTag(slug);
        String aliasSlug = normalizedAlias(rawAlias);
        if (aliasSlug.equals(tag.getSlug())) {
            throw new BadRequestException("El sinónimo ya es el slug canónico de la etiqueta.");
        }
        if (tags.findBySlug(aliasSlug).isPresent()) {
            throw new ConflictException("Ya existe una etiqueta canónica con el slug «" + aliasSlug + "».");
        }
        TagAlias existing = aliases.findBySlug(aliasSlug).orElse(null);
        if (existing != null) {
            if (!existing.getTag().getId().equals(tag.getId())) {
                throw new ConflictException("El sinónimo «" + aliasSlug + "» ya apunta a otra etiqueta.");
            }
            return toManagement(tag);
        }
        TagAlias alias = new TagAlias();
        alias.setSlug(aliasSlug);
        alias.setTag(tag);
        aliases.save(alias);
        audit.record(actor.getUsername(), "tag_alias_added",
                "«" + aliasSlug + "» → «" + tag.getSlug() + "»");
        return toManagement(tag);
    }

    /** Removes one alias without touching the canonical tag or its threads. */
    @Transactional
    public TagManagementDto removeAlias(String slug, String aliasSlug, ForumUser actor) {
        requireStaff(actor);
        Tag tag = requireTag(slug);
        String normalized = normalizedAlias(aliasSlug);
        TagAlias alias = aliases.findBySlug(normalized)
                .orElseThrow(() -> new NotFoundException("Sinónimo", normalized));
        if (!alias.getTag().getId().equals(tag.getId())) {
            throw new NotFoundException("Sinónimo", normalized);
        }
        aliases.delete(alias);
        audit.record(actor.getUsername(), "tag_alias_removed",
                "«" + normalized + "» de «" + tag.getSlug() + "»");
        return toManagement(tag);
    }

    /**
     * Moves links and watches to a canonical destination and preserves the
     * source slug as an alias. A duplicate link or watch is collapsed rather
     * than violating either unique constraint.
     */
    @Transactional
    public TagManagementDto merge(String sourceSlug, String targetSlug, ForumUser actor) {
        requireStaff(actor);
        Tag source = requireTag(sourceSlug);
        Tag target = requireTag(targetSlug);
        if (source.getId().equals(target.getId())) {
            throw new BadRequestException("La etiqueta de origen y la de destino deben ser distintas.");
        }
        if (aliases.findBySlug(source.getSlug()).isPresent()) {
            throw new ConflictException("El slug de origen ya está reservado como sinónimo.");
        }

        for (ThreadTag link : threadTags.findByTagId(source.getId())) {
            if (threadTags.existsByThreadIdAndTagId(link.getThread().getId(), target.getId())) {
                threadTags.delete(link);
            } else {
                link.setTag(target);
                threadTags.save(link);
            }
        }
        threadTags.flush();
        target.setUseCount(threadTags.countByTagId(target.getId()));
        source.setUseCount(0);

        for (TagWatch watch : watches.findByTagId(source.getId())) {
            if (watches.findByTagIdAndUserId(target.getId(), watch.getUser().getId()).isPresent()) {
                watches.delete(watch);
            } else {
                watch.setTag(target);
                watches.save(watch);
            }
        }
        watches.flush();

        for (TagAlias alias : aliases.findByTagIdOrderBySlugAsc(source.getId())) {
            alias.setTag(target);
            aliases.save(alias);
        }
        TagAlias sourceAlias = new TagAlias();
        sourceAlias.setSlug(source.getSlug());
        sourceAlias.setTag(target);
        aliases.save(sourceAlias);
        aliases.flush();
        tags.delete(source);
        tags.flush();

        audit.record(actor.getUsername(), "tag_merged",
                "«" + source.getSlug() + "» → «" + target.getSlug() + "»");
        return toManagement(target);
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
        Tag tag = requireTag(slug);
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

    private Tag requireTag(String slug) {
        String candidate = slug == null ? "" : slug.trim();
        return tags.findBySlug(candidate)
                .orElseGet(() -> aliases.findBySlug(candidate)
                        .map(TagAlias::getTag)
                        .orElseThrow(() -> new NotFoundException("Etiqueta", candidate)));
    }

    private TagManagementDto toManagement(Tag tag) {
        return new TagManagementDto(tag.getSlug(), tag.getTitle(), tag.getUseCount(),
                aliases.findByTagIdOrderBySlugAsc(tag.getId()).stream().map(TagAlias::getSlug).toList());
    }

    private static String normalizedAlias(String rawAlias) {
        if (rawAlias == null || rawAlias.isBlank()) {
            throw new BadRequestException("El sinónimo no puede estar vacío.");
        }
        String slug = slugOf(rawAlias.trim());
        if (slug.isBlank()) {
            throw new BadRequestException("El sinónimo debe contener letras o números.");
        }
        if (slug.length() > 60) {
            throw new BadRequestException("El sinónimo supera los 60 caracteres permitidos.");
        }
        return slug;
    }

    private static void requireStaff(ForumUser actor) {
        if (actor == null || !actor.isStaff()) {
            throw new ForbiddenException("Solo el equipo puede gestionar sinónimos y fusiones de etiquetas.");
        }
    }

    /** A parsed tag: its slug and the title the member typed. */
    private record ParsedTag(String slug, String title) {
    }
}
