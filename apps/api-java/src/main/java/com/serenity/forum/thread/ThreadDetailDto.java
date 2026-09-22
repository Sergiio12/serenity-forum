package com.serenity.forum.thread;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.poll.PollDto;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.tag.TagDto;
import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Full thread view: thread metadata plus one page of messages.
 *
 * @param bookmarked whether the viewer has the thread saved; the thread service
 *                    always renders {@code false} and the controller enriches it
 *                    for authenticated viewers.
 */
public record ThreadDetailDto(Long id, String publicKey, String title, boolean sticky, boolean locked, long viewCount,
        long replyCount, Instant createdAt, MemberCardDto author, String categorySlug, String categoryName,
        boolean watching, boolean deleted, boolean awaitingReview, PollDto poll, boolean bookmarked,
        Long bestAnswerPostId, PrefixDto prefix, List<TagDto> tags, PageResponse<PostDto> posts) {

    /**
     * Returns a copy of this detail with the bookmark flag set.
     */
    public ThreadDetailDto withBookmarked(boolean bookmarked) {
        return new ThreadDetailDto(id, publicKey, title, sticky, locked, viewCount, replyCount, createdAt,
                author,
                categorySlug, categoryName, watching, deleted, awaitingReview, poll, bookmarked,
                bestAnswerPostId, prefix, tags, posts);
    }
}
