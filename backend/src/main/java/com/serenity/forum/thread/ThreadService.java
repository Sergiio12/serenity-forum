package com.serenity.forum.thread;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.mention.MentionService;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.forum.Category;
import com.serenity.forum.poll.PollDto;
import com.serenity.forum.poll.PollService;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostService;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserService;
import com.serenity.forum.watch.WatchService;
import com.serenity.forum.common.WriteAccess;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Thread use cases: board listings, thread creation and rendering, replies and moderation.
 */
@Service
public class ThreadService {

    static final int DEFAULT_PAGE_SIZE = 15;

    private final ThreadStores stores;
    private final PostService postService;
    private final UserService userService;
    private final TrophyService trophyService;
    private final WatchService watchService;
    private final PollService pollService;
    private final MentionService mentionService;

    public ThreadService(ThreadStores stores, PostService postService, UserService userService,
            TrophyService trophyService, WatchService watchService, PollService pollService,
            MentionService mentionService) {
        this.stores = stores;
        this.postService = postService;
        this.userService = userService;
        this.trophyService = trophyService;
        this.watchService = watchService;
        this.pollService = pollService;
        this.mentionService = mentionService;
    }

    /**
     * Lists the threads of a board, fixed threads first.
     */
    @Transactional(readOnly = true)
    public PageResponse<ThreadListItemDto> listByCategory(String slug, int page, int size, String sort) {
        Page<ThreadListItemDto> threads = stores.threads()
                .findByCategorySlug(slug, PageRequest.of(page, size, sortOf(sort)))
                .map(this::toListItem);
        return new PageResponse<>(threads.getContent(), threads.getNumber(), threads.getSize(),
                threads.getTotalElements(), threads.getTotalPages());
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
    public java.util.List<ThreadListItemDto> trending(int limit) {
        return stores.threads().findTrending(java.time.Instant.now().minus(java.time.Duration.ofDays(7)),
                PageRequest.of(0, limit)).stream().map(this::toListItem).toList();
    }

    /**
     * Opens a new thread with its first message and awards any unlocked trophy.
     */
    @Transactional
    public ThreadDetailDto create(String categorySlug, String username, CreateThreadRequest request) {
        Category category = stores.categories().findBySlug(categorySlug)
                .orElseThrow(() -> new NotFoundException("Foro", categorySlug));
        ForumUser author = userService.requireUser(username);
        WriteAccess.requireWritable(author);
        ForumThread thread = new ForumThread();
        thread.setCategory(category);
        thread.setAuthor(author);
        thread.setTitle(request.title());
        stores.threads().save(thread);
        saveFirstPost(thread, author, request.content());
        if (request.poll() != null) {
            pollService.create(thread, request.poll());
        }
        author.setPostCount(author.getPostCount() + 1);
        trophyService.awardNewTrophies(author);
        return get(thread.getId(), username, 0, DEFAULT_PAGE_SIZE);
    }

    /**
     * Renders a thread: metadata, unread state and one page of messages.
     */
    @Transactional
    public ThreadDetailDto get(Long threadId, String viewerUsername, int page, int size) {
        ForumThread thread = requireThread(threadId);
        if (thread.isDeleted() && !isStaff(viewerUsername)) {
            throw new NotFoundException("Hilo", threadId);
        }
        thread.setViewCount(thread.getViewCount() + 1);
        Page<PostDto> posts = postService.pageOfThread(thread, page, size, viewerUsername);
        boolean watching = isWatching(thread, viewerUsername);
        markWatchedAsRead(thread, viewerUsername);
        PollDto poll = pollService.getForThread(threadId, viewerUsername).orElse(null);
        return new ThreadDetailDto(thread.getId(), thread.getTitle(), thread.isSticky(), thread.isLocked(),
                thread.getViewCount(), thread.getReplyCount(), thread.getCreatedAt(),
                userService.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName(), watching, thread.isDeleted(), poll, false,
                thread.getBestAnswerPostId(), PageResponse.from(posts));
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
        ForumUser author = requireUser(username);
        WriteAccess.requireWritable(author);
        return saveReply(thread, author, request.content());
    }

    /**
     * Global feed of the latest messages across every board.
     */
    @Transactional(readOnly = true)
    public PageResponse<FeedItemDto> whatsNew(int page, int size) {
        Page<FeedItemDto> feed = postService.findLatest(PageRequest.of(page, size))
                .map(this::toFeedItem);
        return new PageResponse<>(feed.getContent(), feed.getNumber(), feed.getSize(), feed.getTotalElements(),
                feed.getTotalPages());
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
     * Renders the compact representation of a thread.
     */
    @Transactional(readOnly = true)
    public ThreadListItemDto toListItem(ForumThread thread) {
        return new ThreadListItemDto(thread.getId(), thread.getTitle(), thread.isSticky(), thread.isLocked(),
                thread.getReplyCount(), thread.getViewCount(), thread.getCreatedAt(), thread.getLastPostAt(),
                userService.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName(), thread.getBestAnswerPostId() != null);
    }

    /**
     * Saves a reply updating thread, author counters and trophies.
     */
    public PostDto saveReply(ForumThread thread, ForumUser author, String content) {
        Post post = postService.createReply(thread, author, content);
        thread.setReplyCount(thread.getReplyCount() + 1);
        thread.setLastPostAt(Instant.now());
        author.setPostCount(author.getPostCount() + 1);
        trophyService.awardNewTrophies(author);
        watchService.notifyActivity(thread, author);
        mentionService.notifyMentions(content, author, thread.getId(), thread.getTitle());
        return postService.toDto(post, author);
    }

    /**
     * Saves the first message of a newly created thread.
     */
    public void saveFirstPost(ForumThread thread, ForumUser author, String content) {
        postService.createStarterPost(thread, author, content);
        thread.setLastPostAt(Instant.now());
        mentionService.notifyMentions(content, author, thread.getId(), thread.getTitle());
    }

    private FeedItemDto toFeedItem(Post post) {
        PostDto postDto = postService.toDto(post, null);
        ForumThread thread = post.getThread();
        return new FeedItemDto(postDto, thread.getId(), thread.getTitle(), thread.getCategory().getSlug(),
                thread.getCategory().getName());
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

    private ForumUser requireUser(String username) {
        return userService.requireUser(username);
    }

    private boolean isStaff(String username) {
        if (username == null) {
            return false;
        }
        return userService.requireUser(username).isStaff();
    }
}
