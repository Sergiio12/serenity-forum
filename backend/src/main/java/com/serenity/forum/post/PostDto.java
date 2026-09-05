package com.serenity.forum.post;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;

/**
 * Representation of a message with its author and like information.
 */
public record PostDto(Long id, String content, Instant createdAt, int likeCount, boolean likedByMe,
        MemberCardDto author) {
}
