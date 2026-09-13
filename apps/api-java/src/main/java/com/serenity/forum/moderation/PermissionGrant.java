package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * One permission override entry: the catalogue key and whether it is granted.
 */
public record PermissionGrant(
        @NotBlank
        String permission,

        @NotNull
        Boolean allowed) {
}
