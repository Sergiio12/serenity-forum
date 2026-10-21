package com.serenity.forum.moderation;

import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserPermissionInfoDto;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * The keys of the catalogue one member effectively holds, resolved from a
 * single read of their overrides. Shared by the admin console (what to show
 * in the permissions dialog) and by the private representation of the
 * logged-in member (`/api/auth/me`), so the SPA can open the console to a
 * member with delegated permissions and not only to the team (B-72).
 */
@Component
public class EffectivePermissions {

    private final UserPermissionRepository overrides;

    public EffectivePermissions(UserPermissionRepository overrides) {
        this.overrides = overrides;
    }

    /** Catalogue order, administrators hold everything, one query for the rest. */
    public List<String> of(ForumUser user) {
        List<String> keys = PermissionCatalog.entries().stream().map(UserPermissionInfoDto::key).toList();
        if (user.isAdmin()) {
            return keys;
        }
        Map<String, Boolean> stored = new HashMap<>();
        for (UserPermission override : overrides.findByUserId(user.getId())) {
            stored.put(override.getPermission(), override.isAllowed());
        }
        return keys.stream()
                .filter(key -> stored.getOrDefault(key, user.isStaff() && key.startsWith("moderation.")))
                .toList();
    }
}
