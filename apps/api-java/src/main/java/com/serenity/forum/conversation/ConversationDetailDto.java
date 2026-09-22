package com.serenity.forum.conversation;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Full representation of a conversation: participants and the message thread.
 * {@code messages} holds the newest window of the history (see
 * {@code ConversationService.MAX_MESSAGES_SHOWN}); {@code messageCount} is the
 * whole size, so a reader knows when older messages are not on screen.
 */
public record ConversationDetailDto(Long id, String publicKey, String title, MemberCardDto createdBy,
        List<MemberCardDto> participants, List<ConversationMessageDto> messages, long messageCount,
        Instant createdAt) {
}
