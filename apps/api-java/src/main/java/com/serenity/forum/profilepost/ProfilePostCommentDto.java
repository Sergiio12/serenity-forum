package com.serenity.forum.profilepost;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Rendered comment under a profile wall post, with the like summary the wall
 * needs to draw its "… likes this." strip.
 */
public record ProfilePostCommentDto(Long id, String publicKey, MemberCardDto author, String body,
        long likeCount, boolean likedByMe,
        List<String> likesUsernames, Instant createdAt) {
}
