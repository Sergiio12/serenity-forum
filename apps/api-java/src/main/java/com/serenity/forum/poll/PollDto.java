package com.serenity.forum.poll;

import java.util.List;

/**
 * Rendered poll for the thread page: question, options with counts, the vote of
 * the current viewer and whether the viewer may still vote.
 */
public record PollDto(long id, String question, boolean closed, List<PollOptionDto> options, Long myVotedOptionId,
        long totalVotes, boolean canVote) {
}
