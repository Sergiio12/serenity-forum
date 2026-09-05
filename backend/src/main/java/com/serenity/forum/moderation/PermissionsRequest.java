package com.serenity.forum.moderation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;

/**
 * Payload for replacing the permission overrides of a member.
 */
public record PermissionsRequest(
        @NotEmpty
        List<@Valid PermissionGrant> grants) {
}
