package com.serenity.forum.conversation;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Compact inbox representation of a conversation.
 */
public record ConversationSummaryDto(Long id, String publicKey, String title, MemberCardDto createdBy,
        List<MemberCardDto> participants, LastMessageDto lastMessage, long unread, Instant createdAt) {

    /**
     * Preview of the newest message inside the conversation.
     */
    public record LastMessageDto(String authorUsername, String excerpt, Instant at) {
    }
}
