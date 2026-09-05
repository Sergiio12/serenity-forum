package com.serenity.forum.post;

import java.util.List;

/**
 * Result of reacting to a message: the refreshed summary.
 */
public record ReactionResultDto(int reactionScore, String myReaction, List<ReactionCountDto> reactions) {
}
