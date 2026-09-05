package com.serenity.forum.thread;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.poll.PollDto;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;

/**
 * Full thread view: thread metadata plus one page of messages.
 */
public record ThreadDetailDto(Long id, String title, boolean sticky, boolean locked, long viewCount,
        long replyCount, Instant createdAt, MemberCardDto author, String categorySlug, String categoryName,
        boolean watching, boolean deleted, PollDto poll, PageResponse<PostDto> posts) {
}
