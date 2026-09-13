package com.serenity.forum.moderation;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;

/**
 * One message waiting in the anti-spam quarantine, for the staff queue.
 */
public record QuarantinedPostDto(long postId, long threadId, String threadTitle, MemberCardDto author,
        String content, Instant createdAt) {
}
