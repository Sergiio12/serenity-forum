package com.serenity.forum.post;

/**
 * Result of toggling the pinned state of a message.
 */
public record PinResultDto(long postId, boolean pinned) {
}
