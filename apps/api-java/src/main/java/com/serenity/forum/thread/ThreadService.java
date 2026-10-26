package com.serenity.forum.thread;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.BadRequestException;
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
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserService;
import com.serenity.forum.watch.WatchService;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.moderation.ContentAuthority;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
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
    private final ContentAuthority authority;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public ThreadService(ThreadStores stores, PostService postService, UserService userService,
            WatchService watchService, PollService pollService, ThreadMetadata metadata,
            ReplyPublisher publisher, ContentAuthority authority) {
        this.stores = stores;
        this.authority = authority;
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
        ForumUser author = userService.requireUserForUpdate(username);
        WriteAccess.requireWritable(author);
        ForumThread thread = new ForumThread();
        thread.setCategory(category);
        thread.setAuthor(author);
        thread.setTitle(request.title());
        thread.setPrefix(metadata.resolvePrefix(request.prefix()));
        stores.threads().save(thread);
        // The opening message decides whether the thread is public yet, and
        // the tag watchers are only told about public threads: publish first.
        boolean support = publisher.publishFirstPost(thread, author, request.content(), request.sensitiveContent(),
                quarantine);
        metadata.attachTags(thread, request.tags(), author);
        if (request.poll() != null) {
            pollService.create(thread, request.poll());
        }
        ThreadDetailDto detail = get(thread.getId(), username, 0, DEFAULT_PAGE_SIZE);
        return support ? withSupportOnOpening(detail) : detail;
    }

    /**
     * The same thread view with the support card switched on for its opening
     * message, which is the first (and only) message of a thread just created.
     */
    private static ThreadDetailDto withSupportOnOpening(ThreadDetailDto detail) {
        List<PostDto> posts = new ArrayList<>();
        detail.posts().items().forEach(posts::add);
        if (!posts.isEmpty()) {
            posts.set(0, posts.get(0).withSupportOffered());
        }
        PageResponse<PostDto> page = new PageResponse<>(posts, detail.posts().page(), detail.posts().size(),
                detail.posts().totalElements(), detail.posts().totalPages());
        return new ThreadDetailDto(detail.id(), detail.publicKey(), detail.title(), detail.sticky(), detail.locked(),
                detail.viewCount(), detail.replyCount(), detail.createdAt(), detail.author(), detail.categorySlug(),
                detail.categoryName(), detail.watching(), detail.deleted(), detail.awaitingReview(), detail.poll(),
                detail.bookmarked(), detail.bestAnswerPostId(), detail.prefix(), detail.tags(), page);
    }

    /**
     * Renders a thread for a reader arriving at it and counts the view when
     * the caller says so (the controller asks {@link ThreadViewCounter}).
     */
    @Transactional
    public ThreadDetailDto open(Long threadId, String viewerUsername, int page, int size, boolean countView) {
        ForumUser viewer = viewerOf(viewerUsername);
        ForumThread thread = visibleThread(threadId, viewer);
        long views = thread.getViewCount();
        if (countView) {
            // One atomic increment in the database. Bumping the entity and
            // letting the flush write it re-saved the whole row: it stamped
            // the reader as the last editor and opened an audit revision of
            // the thread on every first visit. The loaded entity is left as
            // it is; the response carries the figure the reader produced.
            stores.threads().countView(thread.getId());
            views++;
        }
        return render(thread, viewer, page, size, views);
    }

    /**
     * Renders a thread: metadata, unread state and one page of messages. Does
     * not count a view: this is the read after a moderation action or from an
     * internal caller, not a reader arriving.
     */
    @Transactional
    public ThreadDetailDto get(Long threadId, String viewerUsername, int page, int size) {
        ForumUser viewer = viewerOf(viewerUsername);
        return render(viewer, visibleThread(threadId, viewer), page, size);
    }

    /**
     * The reader as an entity, {@code null} for a visitor. Resolved once per
     * read and handed down: the page of messages, the watch, the poll, the
     * bookmark and the visibility checks used to look the same row up again
     * each, five statements for one reader.
     */
    ForumUser viewerOf(String viewerUsername) {
        return viewerUsername == null ? null : userService.requireUser(viewerUsername);
    }

    /** The thread as the viewer may see it, or the same 404 the thread page gives. */
    ForumThread visibleThread(Long threadId, ForumUser viewer) {
        // The entity filter hides a deleted thread from the ordinary load. The
        // staff still opens it —the page says it is deleted and offers to restore
        // it—; for everybody else the thread does not exist.
        ForumThread thread = stores.threads().findById(threadId)
                .or(() -> isStaff(viewer) ? stores.threads().findIncludingHidden(threadId) : Optional.empty())
                .orElseThrow(() -> new NotFoundException("Hilo", threadId));
        if (thread.isDeleted() && !isStaff(viewer)) {
            throw new NotFoundException("Hilo", threadId);
        }
        // A thread whose opening still waits in the quarantine is not public yet:
        // its author follows the review from the thread itself, the staff reviews
        // it in place, and for everybody else it does not exist.
        if (thread.isAwaitingReview() && !isAuthorOrStaff(thread, viewer)) {
            throw new NotFoundException("Hilo", threadId);
        }
        return thread;
    }

    private ThreadDetailDto render(ForumUser viewer, ForumThread thread, int page, int size) {
        return render(thread, viewer, page, size, thread.getViewCount());
    }

    private ThreadDetailDto render(ForumThread thread, ForumUser viewer, int page, int size, long views) {
        Long threadId = thread.getId();
        Page<PostDto> posts = postService.pageOfThread(thread, page, size, viewer);
        // The watch row is read once: it says whether the reader follows the
        // thread and, if so, it is what the read marks up to date.
        boolean watching = viewer != null && watchService.markRead(thread, viewer);
        boolean bookmarked = viewer != null
                && stores.bookmarks().existsByThreadIdAndUserId(threadId, viewer.getId());
        PollDto poll = pollService.getForThread(threadId, viewer).orElse(null);
        return new ThreadDetailDto(thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.isSticky(), thread.isLocked(),
                views, thread.getReplyCount(), thread.getCreatedAt(),
                userService.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName(), watching, thread.isDeleted(), thread.isAwaitingReview(), poll,
                bookmarked, thread.getBestAnswerPostId(), metadata.prefixOf(thread), metadata.tagsOf(thread),
                PageResponse.from(posts));
    }

    /**
     * Replaces the tags of a thread. Only its author or the staff.
     */
    @Transactional
    public List<TagDto> setTags(Long threadId, String username, List<String> tags) {
        ForumThread thread = requireThread(threadId);
        requireAuthorOrStaff(thread, username);
        return metadata.attachTags(thread, tags, userService.requireUser(username));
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
        // Thread first, author second: every counter write takes its rows in
        // this order (content, then member), so two of them cannot deadlock.
        ForumThread thread = requireThreadForUpdate(threadId);
        if (thread.isLocked()) {
            throw new BadRequestException("El hilo está cerrado y no admite respuestas.");
        }
        // Nobody replies to a thread the community cannot read yet, its author
        // included: a rejected opening must always be the last message left.
        if (thread.isAwaitingReview()) {
            throw new BadRequestException("El hilo está pendiente de revisión y todavía no admite respuestas.");
        }
        ForumUser author = userService.requireUserForUpdate(username);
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

    /** The thread with its row locked for the transaction: for the writes that move its counters (S-71). */
    private ForumThread requireThreadForUpdate(Long threadId) {
        return stores.threads().findByIdForUpdate(threadId)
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
        return toListItems(related, false);
    }

    @Transactional(readOnly = true)
    public ThreadListItemDto toListItem(ForumThread thread) {
        return toListItem(thread, metadata.tagsOf(thread), metadata.latestVisibleOf(thread).orElse(null),
                userService.toCard(thread.getAuthor()), null);
    }

    /**
     * Renders the compact representation with a preloaded tag list, the
     * latest visible message of the thread (null when nothing is visible) and
     * the card of its author.
     */
    private ThreadListItemDto toListItem(ForumThread thread, List<TagDto> tags, Post latestPost,
            MemberCardDto author, Post opening) {
        return new ThreadListItemDto(thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.isSticky(), thread.isLocked(),
                thread.getReplyCount(), thread.getViewCount(), thread.getCreatedAt(), thread.getLastPostAt(),
                author, thread.getCategory().getSlug(),
                thread.getCategory().getName(), thread.getBestAnswerPostId() != null,
                metadata.prefixOf(thread), tags == null ? List.of() : tags,
                latestPost == null ? null : latestPost.getAuthor().getUsername(),
                latestPost == null ? null : latestPost.getPublicKey(),
                latestPost == null ? null : UserMapper.avatarUrl(latestPost.getAuthor()),
                opening == null ? null : ThreadSummaryService.excerptOf(opening.getContent()));
    }

    /**
     * Renders a whole listing with four batched lookups —tags, latest visible
     * message, previewable opening and author cards— instead of four queries
     * per row.
     */
    @Transactional(readOnly = true)
    public List<ThreadListItemDto> toListItems(List<ForumThread> threads) {
        return toListItems(threads, true);
    }

    /**
     * Same as {@link #toListItems(List)}; without previews the listing skips
     * the opening lookup (the "similar threads" block shows titles only).
     */
    @Transactional(readOnly = true)
    public List<ThreadListItemDto> toListItems(List<ForumThread> threads, boolean previews) {
        Map<Long, List<TagDto>> tags = metadata.tagsForThreads(threads);
        Map<Long, Post> latest = metadata.latestVisibleByThread(threads);
        Map<Long, Post> openings = previews ? metadata.previewableOpeningsByThread(threads) : Map.of();
        Map<Long, MemberCardDto> authors = userService.toCards(threads.stream().map(ForumThread::getAuthor).toList());
        return threads.stream()
                .map(thread -> toListItem(thread, tags.get(thread.getId()), latest.get(thread.getId()),
                        authors.get(thread.getAuthor().getId()), openings.get(thread.getId())))
                .toList();
    }

    /** Same batching for a page. */
    @Transactional(readOnly = true)
    public Page<ThreadListItemDto> toListItems(Page<ForumThread> threads) {
        Map<Long, List<TagDto>> tags = metadata.tagsForThreads(threads.getContent());
        Map<Long, Post> latest = metadata.latestVisibleByThread(threads.getContent());
        Map<Long, Post> openings = metadata.previewableOpeningsByThread(threads.getContent());
        Map<Long, MemberCardDto> authors = userService.toCards(threads.map(ForumThread::getAuthor).getContent());
        return threads.map(thread -> toListItem(thread, tags.get(thread.getId()), latest.get(thread.getId()),
                authors.get(thread.getAuthor().getId()), openings.get(thread.getId())));
    }

    private FeedItemDto toFeedItem(Post post, PostDto postDto, boolean openingPost) {
        ForumThread thread = post.getThread();
        return new FeedItemDto(postDto, thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.getCategory().getSlug(),
                thread.getCategory().getName(), openingPost);
    }

    /**
     * Only the author of the thread or whoever holds {@code moderation.posts} may change its tags or prefix (B-74).
     */
    private void requireAuthorOrStaff(ForumThread thread, String username) {
        ForumUser user = userService.requireUser(username);
        authority.requireAuthorOrModerator(thread.getAuthor(), user,
                "Solo el autor del hilo o el equipo pueden hacerlo.");
    }

    private static boolean isStaff(ForumUser viewer) {
        return viewer != null && viewer.isStaff();
    }

    private static boolean isAuthorOrStaff(ForumThread thread, ForumUser viewer) {
        return viewer != null && (viewer.isStaff() || thread.getAuthor().getId().equals(viewer.getId()));
    }
}
