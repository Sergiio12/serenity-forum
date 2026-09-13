package com.serenity.forum.edithistory;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;

/**
 * One revision of the edit history of a message.
 */
public record EditHistoryDto(Long id, MemberCardDto editor, Instant editedAt, String previousContent,
        String editReason) {
}
