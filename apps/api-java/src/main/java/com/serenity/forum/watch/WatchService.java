package com.serenity.forum.watch;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.post.LatestPostFinder;
import com.serenity.forum.post.Post;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.tag.TagDto;
import com.serenity.forum.tag.TagService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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
        Notice message = Notice.of("{0} respondió en «{1}».", replier.getUsername(), thread.getTitle());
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
     * Marks the watched thread as read up to the thread's latest activity.
     *
     * @return whether the member watches the thread at all
     */
    @Transactional
    public boolean markRead(ForumThread thread, ForumUser user) {
        return watchRepository.findByThreadIdAndUserId(thread.getId(), user.getId())
                .map(watch -> {
                    watch.setLastReadAt(thread.getLastPostAt());
                    watchRepository.save(watch);
                    return true;
                })
                .orElse(false);
    }

    /**
     * Lists the threads watched by a member with their unread flags.
     */
    @Transactional(readOnly = true)
    public PageResponse<WatchedThreadDto> listWatched(ForumUser user, int page, int size) {
        Page<ThreadWatch> result = watchRepository.findByUserId(user.getId(), Pagination.limited(page, size));
        List<WatchedThreadDto> items = toDtos(result.getContent());
        return new PageResponse<>(items, result.getNumber(), result.getSize(),
                result.getTotalElements(), result.getTotalPages());
    }

    /**
     * Renders a page of watch relationships as one listing: tags, latest
     * visible message and author cards (with their settings) are read once
     * for the whole page. Each row used to read its own —four statements
     * per watched thread—, and the item was assembled here by hand instead
     * of by the thread listing, so the two could drift apart.
     */
    private List<WatchedThreadDto> toDtos(List<ThreadWatch> watches) {
        List<ForumThread> threads = watches.stream().map(ThreadWatch::getThread).toList();
        Map<Long, List<TagDto>> tags = tagService.tagsForThreads(threads);
        Map<Long, Post> latest = latestPosts.latestVisibleByThread(threads);
        Map<Long, MemberCardDto> authors = userMapper.toCards(threads.stream().map(ForumThread::getAuthor).toList());
        List<WatchedThreadDto> items = new ArrayList<>(watches.size());
        for (ThreadWatch watch : watches) {
            ForumThread thread = watch.getThread();
            Post latestPost = latest.get(thread.getId());
            ThreadListItemDto item = new ThreadListItemDto(thread.getId(), thread.getPublicKey(),
                    thread.getTitle(), thread.isSticky(),
                    thread.isLocked(), thread.getReplyCount(), thread.getViewCount(), thread.getCreatedAt(),
                    thread.getLastPostAt(), authors.get(thread.getAuthor().getId()), thread.getCategory().getSlug(),
                    thread.getCategory().getName(), thread.getBestAnswerPostId() != null,
                    thread.getPrefix() == null ? null : PrefixDto.from(thread.getPrefix()),
                    tags.getOrDefault(thread.getId(), List.of()),
                    latestPost == null ? null : latestPost.getAuthor().getUsername(),
                    latestPost == null ? null : latestPost.getPublicKey(),
                    latestPost == null ? null : UserMapper.avatarUrl(latestPost.getAuthor()), null);
            boolean hasNew = thread.getLastPostAt().isAfter(watch.getLastReadAt());
            items.add(new WatchedThreadDto(item, hasNew, watch.getCreatedAt()));
        }
        return items;
    }
}
