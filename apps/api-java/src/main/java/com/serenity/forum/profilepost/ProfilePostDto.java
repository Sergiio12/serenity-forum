package com.serenity.forum.profilepost;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Rendered profile post for the member wall, including its threaded comments
 * and the usernames that liked it (up to a few, for the "… likes this" strip).
 */
public record ProfilePostDto(Long id, String publicKey, MemberCardDto author, String body,
        long likeCount, boolean likedByMe,
        List<String> likesUsernames, List<ProfilePostCommentDto> comments, Instant createdAt) {
}
