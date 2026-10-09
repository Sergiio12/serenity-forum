package com.serenity.forum.post;

/** Current thanks counter and the caller's state after toggling a thanks. */
public record ThanksResultDto(long thanksCount, boolean thankedByMe) {
}
