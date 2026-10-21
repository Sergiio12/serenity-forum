package com.serenity.forum.post;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Representation of a message with its author, signature, reaction summary,
 * independent thanks and edit trail.
 *
 * @param supportOffered only in the answer to the member who just wrote or
 *                       edited the message: the client shows them a calm card
 *                       with the help resources. Never set on a read, never
 *                       shown to anybody else, and it says nothing about why.
 */
public record PostDto(Long id, String publicKey, String content, Instant createdAt, MemberCardDto author,
        String authorSignature,
        int reactionScore, String myReaction, List<ReactionCountDto> reactions, long thanksCount,
        boolean thankedByMe, boolean pinned, int editCount, String editReason, boolean ignoredByViewer,
        boolean sensitiveContent, boolean quarantined, boolean supportOffered) {

    /** The same message, with the support card switched on for its author. */
    public PostDto withSupportOffered() {
        return new PostDto(id, publicKey, content, createdAt, author, authorSignature, reactionScore, myReaction,
                reactions, thanksCount, thankedByMe, pinned, editCount, editReason, ignoredByViewer,
                sensitiveContent, quarantined, true);
    }
}
