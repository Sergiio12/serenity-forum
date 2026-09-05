package com.serenity.forum.moderation;

import com.serenity.forum.user.Role;
import jakarta.validation.constraints.NotNull;

/**
 * Payload used by administrators to change the role of a member.
 */
public record RoleRequest(
        @NotNull
        Role role) {
}
