package com.serenity.forum.poll;

/**
 * One rendered option of a poll with its vote count.
 */
public record PollOptionDto(long id, String label, long votes) {
}
