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
 * @param bookmarked whether the viewer has the thread saved; always
 *                    {@code false} for a visitor.
 */
public record ThreadDetailDto(Long id, String publicKey, String title, boolean sticky, boolean locked, long viewCount,
        long replyCount, Instant createdAt, MemberCardDto author, String categorySlug, String categoryName,
        boolean watching, boolean deleted, boolean awaitingReview, PollDto poll, boolean bookmarked,
        Long bestAnswerPostId, PrefixDto prefix, List<TagDto> tags, PageResponse<PostDto> posts) {
}
