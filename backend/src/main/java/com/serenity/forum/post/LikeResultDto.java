package com.serenity.forum.post;

/**
 * Result of toggling a like on a message.
 */
public record LikeResultDto(boolean liked, int likeCount) {
}
