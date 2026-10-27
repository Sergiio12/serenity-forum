package com.serenity.forum.tag;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Watched tags: a member follows a tag and hears about the new threads that
 * wear it. The counterpart of {@code WatchService} at the tag level.
 */
@Service
public class TagWatchService {

    /** Ceiling on bell rings per tagged thread, as for thread watchers. */
    static final int MAX_WATCHER_NOTIFICATIONS = 200;
    /**
     * Tags one member may watch at once (S-107): the list is read whole for
     * the sidebar, the export and every weekly digest, and nobody follows a
     * hundred subjects for real.
     */
    static final int MAX_WATCHED_TAGS = 100;

    private final TagWatchRepository watches;
    private final TagRepository tags;
    private final TagAliasRepository aliases;
    private final ThreadTagRepository threadTags;
    private final NotificationService notifications;

    public TagWatchService(TagWatchRepository watches, TagRepository tags, TagAliasRepository aliases,
            ThreadTagRepository threadTags, NotificationService notifications) {
        this.watches = watches;
        this.tags = tags;
        this.aliases = aliases;
        this.threadTags = threadTags;
        this.notifications = notifications;
    }

    /** Starts watching a tag; idempotent. */
    @Transactional
    public TagWatchStateDto watch(String slug, ForumUser user) {
        Tag tag = requireTag(slug);
        if (watches.findByTagIdAndUserId(tag.getId(), user.getId()).isEmpty()) {
            if (watches.countByUserId(user.getId()) >= MAX_WATCHED_TAGS) {
                throw new BadRequestException("Ya sigues {0} etiquetas, el máximo. Deja alguna para seguir otra.",
                        MAX_WATCHED_TAGS);
            }
            TagWatch watch = new TagWatch();
            watch.setTag(tag);
            watch.setUser(user);
            watches.save(watch);
        }
        return new TagWatchStateDto(true, watches.countByTagId(tag.getId()));
    }

    /** Stops watching a tag; idempotent. */
    @Transactional
    public TagWatchStateDto unwatch(String slug, ForumUser user) {
        Tag tag = requireTag(slug);
        watches.findByTagIdAndUserId(tag.getId(), user.getId()).ifPresent(watches::delete);
        return new TagWatchStateDto(false, watches.countByTagId(tag.getId()));
    }

    /** Watch state of a tag for a member (or an anonymous visitor). */
    @Transactional(readOnly = true)
    public TagWatchStateDto stateOf(String slug, ForumUser user) {
        Tag tag = requireTag(slug);
        boolean watching = user != null && watches.findByTagIdAndUserId(tag.getId(), user.getId()).isPresent();
        return new TagWatchStateDto(watching, watches.countByTagId(tag.getId()));
    }

    /** The tags a member watches, alphabetically. */
    @Transactional(readOnly = true)
    public List<WatchedTagDto> watchedBy(ForumUser user) {
        return watches.findByUserId(user.getId()).stream().map(WatchedTagDto::from).toList();
    }

    /**
     * Rings the bell of everyone watching a tag of the thread, once per
     * member even if they watch several of its tags. Called when a thread
     * becomes visible to the community (creation, or approval from the
     * quarantine) and when new tags are added to a visible thread.
     */
    @Transactional
    public void notifyTaggedThread(ForumThread thread, ForumUser actor, Collection<Tag> newTags) {
        List<Long> tagIds = newTags.stream().map(Tag::getId).toList();
        if (tagIds.isEmpty()) {
            return;
        }
        Map<Long, TagWatch> firstWatchPerMember = new LinkedHashMap<>();
        for (TagWatch watch : watches.findWatchersOf(tagIds, PageRequest.of(0, MAX_WATCHER_NOTIFICATIONS))) {
            firstWatchPerMember.putIfAbsent(watch.getUser().getId(), watch);
        }
        for (TagWatch watch : firstWatchPerMember.values()) {
            Notice message = Notice.of("{0} abrió «{1}» con la etiqueta «{2}».", actor.getUsername(),
                    thread.getTitle(), watch.getTag().getTitle());
            notifications.notify(watch.getUser(), actor, NotificationType.TAG_THREAD, thread.getId(),
                    thread.getTitle(), message);
        }
    }

    /** Same, for every tag the thread currently wears. */
    @Transactional
    public void notifyTaggedThread(ForumThread thread, ForumUser actor) {
        List<Tag> current = threadTags.findByThreadIdOrderByTagTitleAsc(thread.getId()).stream()
                .map(ThreadTag::getTag).toList();
        notifyTaggedThread(thread, actor, current);
    }

    private Tag requireTag(String slug) {
        return tags.findBySlug(slug)
                .orElseGet(() -> aliases.findBySlug(slug)
                        .map(TagAlias::getTag)
                        .orElseThrow(() -> new NotFoundException("Etiqueta", slug)));
    }
}
