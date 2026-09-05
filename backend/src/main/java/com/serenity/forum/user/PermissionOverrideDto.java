package com.serenity.forum.user;

/**
 * One explicit override stored for a member.
 */
public record PermissionOverrideDto(String permission, boolean allowed) {
}
