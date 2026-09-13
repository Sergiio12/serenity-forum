package com.serenity.forum.thread;

/**
 * Result of setting or clearing the best answer of a thread.
 */
public record BestAnswerDto(Long threadId, Long bestAnswerPostId) {
}
