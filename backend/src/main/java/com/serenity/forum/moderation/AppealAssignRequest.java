package com.serenity.forum.moderation;

import jakarta.validation.constraints.Size;

/**
 * Payload for (re)assigning an appeal to a staff member. A null assignee
 * assigns it to the moderator performing the action.
 */
public record AppealAssignRequest(
        @Size(max = 30)
        String assignee) {
}
