package com.serenity.forum.conversation;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Full representation of a conversation: participants and complete message thread.
 */
public record ConversationDetailDto(Long id, String publicKey, String title, MemberCardDto createdBy,
        List<MemberCardDto> participants, List<ConversationMessageDto> messages, Instant createdAt) {
}
