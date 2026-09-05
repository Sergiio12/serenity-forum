package com.serenity.forum.user;

import java.util.List;

/**
 * The effective permission keys of a member plus the stored overrides.
 */
public record UserPermissionsDto(List<String> effective, List<PermissionOverrideDto> overrides) {
}
