package com.serenity.forum.poll;

import jakarta.validation.constraints.NotNull;

/**
 * Payload for voting (or changing the vote) on a poll.
 */
public record PollVoteRequest(
        @NotNull
        Long optionId) {
}
