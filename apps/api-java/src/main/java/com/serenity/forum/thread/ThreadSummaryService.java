package com.serenity.forum.thread;

import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.user.UserService;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Builds the thread map: participants, size and highlights of a thread in
 * a handful of aggregate queries, whatever the length of the conversation.
 */
@Service
public class ThreadSummaryService {

    /** Participants listed by the map; the rest is a figure. */
    static final int TOP_POSTERS = 6;
    /** Most reacted messages the map points to. */
    static final int POPULAR_POSTS = 3;
    /** Length of the excerpt of a popular message. */
    static final int EXCERPT_LENGTH = 160;

    private final ThreadService threads;
    private final PostRepository posts;
    private final UserRepository users;
    private final UserService userService;

    public ThreadSummaryService(ThreadService threads, PostRepository posts, UserRepository users,
            UserService userService) {
        this.threads = threads;
        this.posts = posts;
        this.users = users;
        this.userService = userService;
    }

    /**
     * The map of a thread as the viewer may see it: the same 404 as the
     * thread page for a hidden or still reviewed thread.
     */
    @Transactional(readOnly = true)
    public ThreadSummaryDto summarize(Long threadId, String viewerUsername) {
        ForumUser viewer = threads.viewerOf(viewerUsername);
        ForumThread thread = threads.visibleThread(threadId, viewer);

        List<Object[]> byAuthor = posts.countVisibleByAuthorInThread(threadId);
        long visibleMessages = byAuthor.stream().mapToLong(row -> (Long) row[1]).sum();
        List<Long> topIds = byAuthor.stream().limit(TOP_POSTERS).map(row -> (Long) row[0]).toList();
        Map<Long, MemberCardDto> cards = userService.toCards(users.findAllById(topIds));
        List<ThreadSummaryDto.Participant> topPosters = new ArrayList<>();
        for (Object[] row : byAuthor.subList(0, topIds.size())) {
            MemberCardDto card = cards.get((Long) row[0]);
            if (card != null) {
                topPosters.add(new ThreadSummaryDto.Participant(card, (Long) row[1]));
            }
        }
        List<ThreadSummaryDto.PopularPost> popular = posts
                .findMostReactedInThread(threadId, PageRequest.of(0, POPULAR_POSTS)).stream()
                .map(ThreadSummaryService::toPopular)
                .toList();
        return new ThreadSummaryDto(Math.max(0, visibleMessages - 1), byAuthor.size(), thread.getViewCount(),
                posts.sumVisibleReactionsInThread(threadId), thread.getCreatedAt(), thread.getLastPostAt(),
                topPosters, popular);
    }

    private static ThreadSummaryDto.PopularPost toPopular(Post post) {
        return new ThreadSummaryDto.PopularPost(post.getId(), post.getPublicKey(), post.getAuthor().getUsername(),
                excerptOf(post.getContent()), post.getLikeCount(), post.getCreatedAt());
    }

    /**
     * The first words of a message as plain text: one line, markup marks
     * dropped, cut at a word boundary with an ellipsis.
     */
    static String excerptOf(String content) {
        if (content == null) {
            return "";
        }
        String flat = content.replaceAll("<[^>]+>", " ")
                .replaceAll("[*_`>#]+", "")
                .replaceAll("\\s+", " ")
                .trim();
        if (flat.length() <= EXCERPT_LENGTH) {
            return flat;
        }
        int cut = flat.lastIndexOf(' ', EXCERPT_LENGTH);
        String head = flat.substring(0, cut > EXCERPT_LENGTH / 2 ? cut : EXCERPT_LENGTH).trim();
        // «hasta 8.…» reads badly: the ellipsis replaces a trailing stop or comma.
        return head.replaceAll("[.,;:]+$", "") + "…";
    }
}
