package com.serenity.forum.user;

import java.util.Set;

/**
 * Catalogue entry of a granular permission: key, label and the roles that
 * hold it by default.
 */
public record UserPermissionInfoDto(String key, String label, Set<Role> defaultRoles) {
}
