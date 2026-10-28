package com.serenity.forum.conversation;

import java.util.List;

/** A bounded page of older messages, ordered from oldest to newest. */
public record ConversationHistoryDto(List<ConversationMessageDto> messages, boolean hasMore) {
}
