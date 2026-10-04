package com.serenity.forum.post;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Representation of a message with its author, signature, reaction summary,
 * independent thanks and edit trail.
 */
public record PostDto(Long id, String publicKey, String content, Instant createdAt, MemberCardDto author,
        String authorSignature,
        int reactionScore, String myReaction, List<ReactionCountDto> reactions, long thanksCount,
        boolean thankedByMe, boolean pinned, int editCount, String editReason, boolean ignoredByViewer,
        boolean sensitiveContent, boolean quarantined) {
}
