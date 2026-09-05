package com.serenity.forum.profilepost;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;

/**
 * Rendered profile post for the member wall.
 */
public record ProfilePostDto(Long id, MemberCardDto author, String body, long likeCount, boolean likedByMe,
        Instant createdAt) {
}
