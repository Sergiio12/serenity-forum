package com.serenity.forum.conversation;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;

/**
 * One rendered message of a conversation thread.
 */
public record ConversationMessageDto(Long id, MemberCardDto author, String body, Instant createdAt) {
}
