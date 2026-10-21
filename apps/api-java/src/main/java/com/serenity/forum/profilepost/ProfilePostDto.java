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
        List<String> likesUsernames, List<ProfilePostCommentDto> comments, Instant createdAt,
        boolean supportOffered) {

    /**
     * The same wall post, with the support card switched on for whoever just
     * wrote on it. Only ever set in the answer to a write, never on a read.
     */
    public ProfilePostDto withSupportOffered() {
        return new ProfilePostDto(id, publicKey, author, body, likeCount, likedByMe, likesUsernames, comments,
                createdAt, true);
    }
}
