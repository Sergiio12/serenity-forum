package com.serenity.forum.thread;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.category.Category;
import com.serenity.forum.poll.PollDto;
import com.serenity.forum.poll.PollService;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostService;
import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.tag.TagDto;
import com.serenity.forum.tag.ThreadTag;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserService;
import com.serenity.forum.watch.WatchService;
import com.serenity.forum.common.WriteAccess;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Thread use cases: board listings, thread creation and rendering, replies and moderation.
 */
@Service
public class ThreadService {

    static final int DEFAULT_PAGE_SIZE = 15;

    private final ThreadStores stores;
    private final PostService postService;
    private final UserService userService;
    private final WatchService watchService;
    private final PollService pollService;
    private final ThreadMetadata metadata;
    private final ReplyPublisher publisher;

    public ThreadService(ThreadStores stores, PostService postService, UserService userService,
            WatchService watchService, PollService pollService, ThreadMetadata metadata,
            ReplyPublisher publisher) {
        this.stores = stores;
        this.postService = postService;
        this.userService = userService;
        this.watchService = watchService;
        this.pollService = pollService;
        this.metadata = metadata;
        this.publisher = publisher;
    }

    /**
     * Lists the threads of a board, fixed threads first, optionally filtered
     * by prefix.
     */
    @Transactional(readOnly = true)
    public PageResponse<ThreadListItemDto> listByCategory(String slug, int page, int size, String sort,
            String prefixKey) {
        // Un foro que no existe es un 404, igual que su ficha: sin esta
        // comprobación la consulta devolvía una página vacía y el cliente no
        // podía distinguir «foro sin hilos» de «foro inexistente».
        if (!stores.categories().existsBySlug(slug)) {
            throw new NotFoundException("Foro", slug);
        }
        Page<ForumThread> threads;
        if (prefixKey == null || prefixKey.isBlank()) {
            threads = stores.threads().findByCategorySlug(slug, Pagination.limited(page, size, sortOf(sort)));
        } else {
            var prefix = metadata.resolvePrefix(prefixKey);
            threads = stores.threads().findByCategorySlugAndPrefixKey(slug, prefix.getPrefixKey(),
                    Pagination.limited(page, size, sortOf(sort)));
        }
        Page<ThreadListItemDto> items = toListItems(threads);
        return new PageResponse<>(items.getContent(), items.getNumber(), items.getSize(),
                items.getTotalElements(), items.getTotalPages());
    }

    /**
     * Maps the public sort key to a JPA sort: fixed threads always lead.
     */
    private org.springframework.data.domain.Sort sortOf(String sort) {
        org.springframework.data.domain.Sort secondary = switch (sort == null ? "last" : sort) {
            case "replies" -> org.springframework.data.domain.Sort.by("replyCount").descending();
            case "views" -> org.springframework.data.domain.Sort.by("viewCount").descending();
            case "new" -> org.springframework.data.domain.Sort.by("createdAt").descending();
            default -> org.springframework.data.domain.Sort.by("lastPostAt").descending();
        };
        return org.springframework.data.domain.Sort.by("sticky").descending().and(secondary);
    }

    /**
     * The most active threads of the last seven days, newest activity first.
     */
    @Transactional(readOnly = true)
    public List<ThreadListItemDto> trending(int limit) {
        List<ForumThread> threads = stores.threads().findTrending(
                Instant.now().minus(java.time.Duration.ofDays(7)), PageRequest.of(0, limit));
        return toListItems(threads);
    }

    /**
     * Opens a new thread with its first message and awards any unlocked trophy.
     */
    @Transactional
    public ThreadDetailDto create(String categorySlug, String username, CreateThreadRequest request) {
        return create(categorySlug, username, request, true);
    }

    /**
     * Creates a thread choosing whether the opening message can be held in
     * the anti-spam quarantine (false for the demo seed).
     */
    @Transactional
    public ThreadDetailDto create(String categorySlug, String username, CreateThreadRequest request,
            boolean quarantine) {
        Category category = stores.categories().findBySlug(categorySlug)
                .orElseThrow(() -> new NotFoundException("Foro", categorySlug));
        ForumUser author = userService.requireUser(username);
        WriteAccess.requireWritable(author);
        ForumThread thread = new ForumThread();
        thread.setCategory(category);
        thread.setAuthor(author);
        thread.setTitle(request.title());
        thread.setPrefix(metadata.resolvePrefix(request.prefix()));
        stores.threads().save(thread);
        metadata.attachTags(thread, request.tags());
        publisher.publishFirstPost(thread, author, request.content(), request.sensitiveContent(), quarantine);
        if (request.poll() != null) {
            pollService.create(thread, request.poll());
        }
        return get(thread.getId(), username, 0, DEFAULT_PAGE_SIZE);
    }

    /**
     * Renders a thread for a reader arriving at it and counts the view when
     * the caller says so (the controller asks {@link ThreadViewCounter}).
     */
    @Transactional
    public ThreadDetailDto open(Long threadId, String viewerUsername, int page, int size, boolean countView) {
        ForumThread thread = visibleThread(threadId, viewerUsername);
        if (countView) {
            thread.setViewCount(thread.getViewCount() + 1);
        }
        return render(thread, viewerUsername, page, size);
    }

    /**
     * Renders a thread: metadata, unread state and one page of messages. Does
     * not count a view: this is the read after a moderation action or from an
     * internal caller, not a reader arriving.
     */
    @Transactional
    public ThreadDetailDto get(Long threadId, String viewerUsername, int page, int size) {
        return render(visibleThread(threadId, viewerUsername), viewerUsername, page, size);
    }

    private ForumThread visibleThread(Long threadId, String viewerUsername) {
        ForumThread thread = requireThread(threadId);
        if (thread.isDeleted() && !isStaff(viewerUsername)) {
            throw new NotFoundException("Hilo", threadId);
        }
        // A thread whose opening still waits in the quarantine is not public yet:
        // its author follows the review from the thread itself, the staff reviews
        // it in place, and for everybody else it does not exist.
        if (thread.isAwaitingReview() && !isAuthorOrStaff(thread, viewerUsername)) {
            throw new NotFoundException("Hilo", threadId);
        }
        return thread;
    }

    private ThreadDetailDto render(ForumThread thread, String viewerUsername, int page, int size) {
        Long threadId = thread.getId();
        Page<PostDto> posts = postService.pageOfThread(thread, page, size, viewerUsername);
        boolean watching = isWatching(thread, viewerUsername);
        markWatchedAsRead(thread, viewerUsername);
        PollDto poll = pollService.getForThread(threadId, viewerUsername).orElse(null);
        return new ThreadDetailDto(thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.isSticky(), thread.isLocked(),
                thread.getViewCount(), thread.getReplyCount(), thread.getCreatedAt(),
                userService.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName(), watching, thread.isDeleted(), thread.isAwaitingReview(), poll,
                false, thread.getBestAnswerPostId(), metadata.prefixOf(thread), metadata.tagsOf(thread),
                PageResponse.from(posts));
    }

    /**
     * Replaces the tags of a thread. Only its author or the staff.
     */
    @Transactional
    public List<TagDto> setTags(Long threadId, String username, List<String> tags) {
        ForumThread thread = requireThread(threadId);
        requireAuthorOrStaff(thread, username);
        return metadata.attachTags(thread, tags);
    }

    /**
     * Sets or clears the prefix of a thread. Only its author or the staff.
     */
    @Transactional
    public PrefixDto setPrefix(Long threadId, String username, String prefixKey) {
        ForumThread thread = requireThread(threadId);
        requireAuthorOrStaff(thread, username);
        var prefix = metadata.resolvePrefix(prefixKey);
        thread.setPrefix(prefix);
        return prefix == null ? null : PrefixDto.from(prefix);
    }

    /**
     * Adds a reply to a thread, unless the thread is locked.
     */
    @Transactional
    public PostDto reply(Long threadId, String username, ReplyRequest request) {
        ForumThread thread = requireThread(threadId);
        if (thread.isLocked()) {
            throw new BadRequestException("El hilo está cerrado y no admite respuestas.");
        }
        // Nobody replies to a thread the community cannot read yet, its author
        // included: a rejected opening must always be the last message left.
        if (thread.isAwaitingReview()) {
            throw new BadRequestException("El hilo está pendiente de revisión y todavía no admite respuestas.");
        }
        ForumUser author = userService.requireUser(username);
        WriteAccess.requireWritable(author);
        return publisher.publishReply(thread, author, request.content(), request.sensitiveContent());
    }

    /**
     * Reply of the demo seed and system flows: same side effects, but never
     * held in the anti-spam quarantine.
     */
    @Transactional
    public PostDto replySeed(Long threadId, String username, ReplyRequest request) {
        ForumThread thread = requireThread(threadId);
        if (thread.isLocked()) {
            throw new BadRequestException("El hilo está cerrado y no admite respuestas.");
        }
        ForumUser author = userService.requireUser(username);
        WriteAccess.requireWritable(author);
        return publisher.publishSeedReply(thread, author, request.content(), request.sensitiveContent());
    }

    /**
     * Global feed of the latest messages across every board, as the viewer sees
     * them: their own reaction, the authors they ignore flagged, and each entry
     * saying whether the message opened its thread or answered in it.
     */
    @Transactional(readOnly = true)
    public PageResponse<FeedItemDto> whatsNew(int page, int size, String viewerUsername) {
        Page<Post> latest = postService.findLatest(Pagination.limited(page, size));
        Page<PostDto> dtos = postService.toPage(latest, viewerUsername);
        Set<Long> openers = postService.openingPostIds(
                latest.getContent().stream().map(post -> post.getThread().getId()).collect(Collectors.toSet()));
        List<FeedItemDto> items = new ArrayList<>();
        List<Post> posts = latest.getContent();
        List<PostDto> mapped = dtos.getContent();
        for (int i = 0; i < posts.size(); i++) {
            items.add(toFeedItem(posts.get(i), mapped.get(i), openers.contains(posts.get(i).getId())));
        }
        return new PageResponse<>(items, latest.getNumber(), latest.getSize(), latest.getTotalElements(),
                latest.getTotalPages());
    }

    /**
     * Loads a thread entity or fails with a 404.
     */
    @Transactional(readOnly = true)
    public ForumThread requireThread(Long threadId) {
        return stores.threads().findById(threadId)
                .orElseThrow(() -> new NotFoundException("Hilo", threadId));
    }

    /**
     * One page of the threads wearing a tag, newest activity first.
     */
    @Transactional(readOnly = true)
    public PageResponse<ThreadListItemDto> listByTag(String slug, int page, int size) {
        Page<ForumThread> threads = stores.threadTags().pageByTagSlug(slug, Pagination.limited(page, size))
                .map(ThreadTag::getThread);
        Page<ThreadListItemDto> items = toListItems(threads);
        return new PageResponse<>(items.getContent(), items.getNumber(), items.getSize(),
                items.getTotalElements(), items.getTotalPages());
    }

    /**
     * Threads related to the given one, XenForo style: first those sharing at
     * least one tag (busiest first), falling back to the latest threads of the
     * same board. Used by the "similar threads" block under the posts.
     */
    @Transactional(readOnly = true)
    public List<ThreadListItemDto> similar(Long threadId, int limit) {
        ForumThread origin = stores.threads().findById(threadId)
                .orElseThrow(() -> new NotFoundException("Hilo", String.valueOf(threadId)));
        List<String> tagSlugs = stores.threadTags().findByThreadIdOrderByTagTitleAsc(threadId).stream()
                .map(link -> link.getTag().getSlug()).toList();
        List<ForumThread> related = List.of();
        if (!tagSlugs.isEmpty()) {
            related = stores.threadTags().findThreadsWithTags(tagSlugs, threadId,
                    PageRequest.of(0, limit));
        }
        if (related.isEmpty()) {
            related = stores.threads().findByCategorySlug(origin.getCategory().getSlug(),
                            PageRequest.of(0, limit + 1, Sort.by(Sort.Direction.DESC, "lastPostAt"))).getContent()
                    .stream()
                    .filter(thread -> !thread.getId().equals(threadId) && !thread.isDeleted())
                    .limit(limit)
                    .toList();
        }
        return toListItems(related);
    }

    @Transactional(readOnly = true)
    public ThreadListItemDto toListItem(ForumThread thread) {
        return toListItem(thread, metadata.tagsOf(thread), metadata.latestVisibleOf(thread).orElse(null));
    }

    /**
     * Renders the compact representation with a preloaded tag list and the
     * latest visible message of the thread (null when nothing is visible).
     */
    public ThreadListItemDto toListItem(ForumThread thread, List<TagDto> tags, Post latestPost) {
        return new ThreadListItemDto(thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.isSticky(), thread.isLocked(),
                thread.getReplyCount(), thread.getViewCount(), thread.getCreatedAt(), thread.getLastPostAt(),
                userService.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName(), thread.getBestAnswerPostId() != null,
                metadata.prefixOf(thread), tags == null ? List.of() : tags,
                latestPost == null ? null : latestPost.getAuthor().getUsername(),
                latestPost == null ? null : latestPost.getPublicKey());
    }

    /**
     * Renders a whole listing with two batched lookups —tags and latest visible
     * message— instead of two queries per row.
     */
    @Transactional(readOnly = true)
    public List<ThreadListItemDto> toListItems(List<ForumThread> threads) {
        Map<Long, List<TagDto>> tags = metadata.tagsForThreads(threads);
        Map<Long, Post> latest = metadata.latestVisibleByThread(threads);
        return threads.stream()
                .map(thread -> toListItem(thread, tags.get(thread.getId()), latest.get(thread.getId())))
                .toList();
    }

    /** Same batching for a page. */
    @Transactional(readOnly = true)
    public Page<ThreadListItemDto> toListItems(Page<ForumThread> threads) {
        Map<Long, List<TagDto>> tags = metadata.tagsForThreads(threads.getContent());
        Map<Long, Post> latest = metadata.latestVisibleByThread(threads.getContent());
        return threads.map(thread -> toListItem(thread, tags.get(thread.getId()), latest.get(thread.getId())));
    }

    private FeedItemDto toFeedItem(Post post, PostDto postDto, boolean openingPost) {
        ForumThread thread = post.getThread();
        return new FeedItemDto(postDto, thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.getCategory().getSlug(),
                thread.getCategory().getName(), openingPost);
    }

    /**
     * Only the author of the thread or the staff may change its tags or prefix.
     */
    private void requireAuthorOrStaff(ForumThread thread, String username) {
        ForumUser user = userService.requireUser(username);
        boolean author = thread.getAuthor().getId().equals(user.getId());
        if (!author && !user.isStaff()) {
            throw new ForbiddenException("Solo el autor del hilo o el equipo pueden hacerlo.");
        }
    }

    private boolean isWatching(ForumThread thread, String viewerUsername) {
        if (viewerUsername == null) {
            return false;
        }
        return watchService.isWatching(thread, userService.requireUser(viewerUsername));
    }

    private void markWatchedAsRead(ForumThread thread, String viewerUsername) {
        if (viewerUsername == null) {
            return;
        }
        watchService.markRead(thread, userService.requireUser(viewerUsername));
    }

    private boolean isStaff(String username) {
        if (username == null) {
            return false;
        }
        return userService.requireUser(username).isStaff();
    }

    private boolean isAuthorOrStaff(ForumThread thread, String username) {
        if (username == null) {
            return false;
        }
        ForumUser user = userService.requireUser(username);
        return user.isStaff() || thread.getAuthor().getId().equals(user.getId());
    }
}
