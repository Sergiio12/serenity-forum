package com.serenity.forum.watch;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.post.LatestPostFinder;
import com.serenity.forum.post.Post;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.tag.TagService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Thread following ("watch") use cases.
 */
@Service
public class WatchService {

    private static final int MAX_WATCHER_NOTIFICATIONS = 30;

    private final ThreadWatchRepository watchRepository;
    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final NotificationService notificationService;
    private final TagService tagService;
    private final LatestPostFinder latestPosts;

    public WatchService(ThreadWatchRepository watchRepository, UserRepository userRepository, UserMapper userMapper,
            NotificationService notificationService, TagService tagService, LatestPostFinder latestPosts) {
        this.watchRepository = watchRepository;
        this.latestPosts = latestPosts;
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.notificationService = notificationService;
        this.tagService = tagService;
    }

    /**
     * Notifies the thread author and every watcher (except the replier) about a
     * new reply. The notification carries the reply itself, so the bell opens
     * the thread on its page.
     */
    @Transactional
    public void notifyActivity(ForumThread thread, ForumUser replier, Long replyId) {
        String message = replier.getUsername() + " respondió en «" + thread.getTitle() + "».";
        notificationService.notify(thread.getAuthor(), replier, NotificationType.REPLY, thread.getId(), replyId,
                thread.getTitle(), message);
        for (ThreadWatch watch : watchRepository.findByThreadId(thread.getId(),
                PageRequest.of(0, MAX_WATCHER_NOTIFICATIONS))) {
            notificationService.notify(watch.getUser(), replier, NotificationType.REPLY, thread.getId(), replyId,
                    thread.getTitle(), message);
        }
    }

    /**
     * Loads a member entity by username or fails with a 404.
     */
    @Transactional(readOnly = true)
    public ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    /**
     * Toggles the watch state of the member over the thread.
     *
     * @return {@code true} when the thread is now watched
     */
    @Transactional
    public boolean toggle(ForumThread thread, ForumUser user) {
        return watchRepository.findByThreadIdAndUserId(thread.getId(), user.getId())
                .map(watch -> {
                    watchRepository.delete(watch);
                    return false;
                })
                .orElseGet(() -> {
                    ThreadWatch watch = new ThreadWatch();
                    watch.setThread(thread);
                    watch.setUser(user);
                    watchRepository.save(watch);
                    return true;
                });
    }

    /**
     * Returns {@code true} when the member watches the thread.
     */
    @Transactional(readOnly = true)
    public boolean isWatching(ForumThread thread, ForumUser user) {
        return watchRepository.existsByThreadIdAndUserId(thread.getId(), user.getId());
    }

    /**
     * Marks the watched thread as read up to the thread's latest activity.
     */
    @Transactional
    public void markRead(ForumThread thread, ForumUser user) {
        watchRepository.findByThreadIdAndUserId(thread.getId(), user.getId())
                .ifPresent(watch -> {
                    watch.setLastReadAt(thread.getLastPostAt());
                    watchRepository.save(watch);
                });
    }

    /**
     * Lists the threads watched by a member with their unread flags.
     */
    @Transactional(readOnly = true)
    public PageResponse<WatchedThreadDto> listWatched(ForumUser user, int page, int size) {
        Page<WatchedThreadDto> result = watchRepository
                .findByUserId(user.getId(), Pagination.limited(page, size))
                .map(watch -> toDto(watch, user));
        return new PageResponse<>(result.getContent(), result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    /**
     * Renders the DTO of a watch relationship.
     */
    public WatchedThreadDto toDto(ThreadWatch watch, ForumUser viewer) {
        ForumThread thread = watch.getThread();
        Post latest = latestPosts.latestVisibleOf(thread).orElse(null);
        ThreadListItemDto item = new ThreadListItemDto(thread.getId(), thread.getPublicKey(),
                thread.getTitle(), thread.isSticky(),
                thread.isLocked(), thread.getReplyCount(), thread.getViewCount(), thread.getCreatedAt(),
                thread.getLastPostAt(), userMapper.toCard(thread.getAuthor()), thread.getCategory().getSlug(),
                thread.getCategory().getName(), thread.getBestAnswerPostId() != null,
                thread.getPrefix() == null ? null : PrefixDto.from(thread.getPrefix()),
                tagService.tagsOf(thread),
                latest == null ? null : latest.getAuthor().getUsername(),
                latest == null ? null : latest.getPublicKey());
        boolean hasNew = thread.getLastPostAt().isAfter(watch.getLastReadAt());
        return new WatchedThreadDto(item, hasNew, watch.getCreatedAt());
    }
}
