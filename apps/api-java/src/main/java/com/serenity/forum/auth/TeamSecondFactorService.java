package com.serenity.forum.auth;

import com.serenity.forum.moderation.EffectivePermissions;
import com.serenity.forum.moderation.UserPermission;
import com.serenity.forum.moderation.UserPermissionRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Second-factor coverage of everyone who holds permissions (B-83): the
 * team by role plus the members with a delegated key (S-27). The most
 * exposed accounts come first —no factor, then code only, then passkeys—
 * so the administration sees at a glance where a phishing page would still
 * work. Read only; the rescue stays with {@link SecondFactorRecoveryService}.
 */
@Service
public class TeamSecondFactorService {

    private static final Comparator<TeamSecondFactorDto> MOST_EXPOSED_FIRST = Comparator
            .comparingInt(TeamSecondFactorService::exposure)
            .thenComparing(TeamSecondFactorDto::username, String.CASE_INSENSITIVE_ORDER);

    private final UserRepository users;
    private final UserPermissionRepository overrides;
    private final EffectivePermissions permissions;
    private final PasskeyCredentialRepository passkeys;

    public TeamSecondFactorService(UserRepository users, UserPermissionRepository overrides,
            EffectivePermissions permissions, PasskeyCredentialRepository passkeys) {
        this.users = users;
        this.overrides = overrides;
        this.permissions = permissions;
        this.passkeys = passkeys;
    }

    @Transactional(readOnly = true)
    public List<TeamSecondFactorDto> overview() {
        Map<Long, ForumUser> holders = new LinkedHashMap<>();
        for (ForumUser member : users.findByRoleInAndDeletedAtIsNull(List.of(Role.ADMIN, Role.STAFF))) {
            holders.put(member.getId(), member);
        }
        for (UserPermission grant : overrides.findByAllowedTrue()) {
            ForumUser member = grant.getUser();
            if (!member.isDeleted()) {
                holders.putIfAbsent(member.getId(), member);
            }
        }
        return holders.values().stream()
                .map(member -> TeamSecondFactorDto.of(member.getUsername(), member.getRole().name(),
                        permissions.of(member), member.isTotpEnabled(), (int) passkeys.countByUser(member),
                        member.getLastSeenAt()))
                .filter(row -> !row.permissions().isEmpty())
                .sorted(MOST_EXPOSED_FIRST)
                .toList();
    }

    /** 0 = nothing beyond the password, 1 = code only, 2 = code and passkey, 3 = passkey only. */
    private static int exposure(TeamSecondFactorDto row) {
        if (row.passkeyCount() == 0) {
            return row.totpEnabled() ? 1 : 0;
        }
        return row.totpEnabled() ? 2 : 3;
    }
}
