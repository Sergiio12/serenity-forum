package com.serenity.forum.thread;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.forum.Category;
import com.serenity.forum.forum.CategoryRepository;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostService;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.watch.WatchService;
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

    private static final int DEFAULT_PAGE_SIZE = 15;

    private final ForumThreadRepository threadRepository;
    private final CategoryRepository categoryRepository;
    private final PostService postService;
    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final TrophyService trophyService;
    private final WatchService watchService;

    public ThreadService(ForumThreadRepository threadRepository, CategoryRepository categoryRepository,
            PostService postService, UserRepository userRepository, UserMapper userMapper,
            TrophyService trophyService, WatchService watchService) {
        this.threadRepository = threadRepository;
        this.categoryRepository = categoryRepository;
        this.postService = postService;
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.trophyService = trophyService;
        this.watchService = watchService;
    }

    /**
     * Lists the threads of a board, fixed threads first.
     */
    @Transactional(readOnly = true)
    public PageResponse<ThreadListItemDto> listByCategory(String slug, int page, int size) {
        Page<ThreadListItemDto> threads = threadRepository.findByCategorySlug(slug, PageRequest.of(page, size))
                .map(this::toListItem);
        return new PageResponse<>(threads.getContent(), threads.getNumber(), threads.getSize(),
                threads.getTotalElements(), threads.getTotalPages());
    }

    /**
     * Opens a new thread with its first message and awards any unlocked trophy.
     */
    @Transactional
    public ThreadDetailDto create(String categorySlug, String username, CreateThreadRequest request) {
        Category category = categoryRepository.findBySlug(categorySlug)
                .orElseThrow(() -> new NotFoundException("Foro", categorySlug));
        ForumUser author = requireUser(username);
        ForumThread thread = new ForumThread();
        thread.setCategory(category);
        thread.setAuthor(author);
        thread.setTitle(request.title());
        threadRepository.save(thread);
        saveFirstPost(thread, author, request.content());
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
        thread.setViewCount(thread.getViewCount() + 1);
        Page<PostDto> posts = postService.pageOfThread(thread, page, size, viewerUsername);
        boolean watching = isWatching(thread, viewerUsername);
        markWatchedAsRead(thread, viewerUsername);
        return new ThreadDetailDto(thread.getId(), thread.getTitle(), thread.isSticky(), thread.isLocked(),
                thread.getViewCount(), thread.getReplyCount(), thread.getCreatedAt(),
                userMapper.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName(), watching, PageResponse.from(posts));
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
        return saveReply(thread, author, request.content());
    }

    /**
     * Applies a moderation action (fix or close) over a thread.
     */
    @Transactional
    public ThreadListItemDto moderate(Long threadId, String username, ModerateThreadRequest request) {
        ForumThread thread = requireThread(threadId);
        ForumUser staff = requireUser(username);
        requireStaff(staff);
        thread.setSticky(request.sticky());
        thread.setLocked(request.locked());
        return toListItem(thread);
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
        return threadRepository.findById(threadId)
                .orElseThrow(() -> new NotFoundException("Hilo", threadId));
    }

    /**
     * Renders the compact representation of a thread.
     */
    @Transactional(readOnly = true)
    public ThreadListItemDto toListItem(ForumThread thread) {
        return new ThreadListItemDto(thread.getId(), thread.getTitle(), thread.isSticky(), thread.isLocked(),
                thread.getReplyCount(), thread.getViewCount(), thread.getCreatedAt(), thread.getLastPostAt(),
                userMapper.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName());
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
        return postService.toDto(post, author);
    }

    /**
     * Saves the first message of a newly created thread.
     */
    public void saveFirstPost(ForumThread thread, ForumUser author, String content) {
        postService.createStarterPost(thread, author, content);
        thread.setLastPostAt(Instant.now());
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
        ForumUser viewer = userRepository.findByUsername(viewerUsername).orElse(null);
        if (viewer == null) {
            return false;
        }
        return watchService.isWatching(thread, viewer);
    }

    private void markWatchedAsRead(ForumThread thread, String viewerUsername) {
        if (viewerUsername == null) {
            return;
        }
        ForumUser viewer = userRepository.findByUsername(viewerUsername).orElse(null);
        if (viewer != null) {
            watchService.markRead(thread, viewer);
        }
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private void requireStaff(ForumUser user) {
        if (!user.isStaff()) {
            throw new ForbiddenException("Solo el equipo de moderación puede moderar hilos.");
        }
    }
}
