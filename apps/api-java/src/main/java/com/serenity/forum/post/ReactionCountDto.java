package com.serenity.forum.post;

/**
 * One rendered bucket of the reaction summary: type and how many members chose it.
 */
public record ReactionCountDto(String type, long count) {
}
