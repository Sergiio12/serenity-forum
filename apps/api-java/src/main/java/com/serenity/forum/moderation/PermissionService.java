package com.serenity.forum.moderation;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.PermissionOverrideDto;
import com.serenity.forum.user.UserPermissionInfoDto;
import com.serenity.forum.user.UserPermissionsDto;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Evaluates granular permissions. Administrators always pass; an explicit
 * override wins over the role default; staff default to the {@code
 * moderation.*} set and members default to none.
 */
@Service
public class PermissionService {

    private final UserPermissionRepository permissionRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final com.serenity.forum.security.AuthRejectionAuditor rejections;
    private final ServerMessages messages;

    public PermissionService(UserPermissionRepository permissionRepository, UserRepository userRepository,
            ModerationService moderationService,
            com.serenity.forum.security.AuthRejectionAuditor rejections, ServerMessages messages) {
        this.permissionRepository = permissionRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.rejections = rejections;
        this.messages = messages;
    }

    /** The catalogue with its labels in the language of the request, for the admin console. */
    public List<UserPermissionInfoDto> catalogue() {
        return PermissionCatalog.entries().stream()
                .map(entry -> new UserPermissionInfoDto(entry.key(), messages.translate(entry.label()),
                        entry.defaultRoles()))
                .toList();
    }

    /**
     * True when the member holds the permission, by override or by role.
     */
    @Transactional(readOnly = true)
    public boolean has(ForumUser user, String key) {
        if (user.isAdmin()) {
            return true;
        }
        var override = permissionRepository.findByUserIdAndPermission(user.getId(), key);
        if (override.isPresent()) {
            return override.get().isAllowed();
        }
        return user.isStaff() && key.startsWith("moderation.");
    }

    /**
     * Requires the permission or fails with a 403, recording the refusal.
     *
     * <p>The recording is not decoration. Every administration route is guarded
     * here rather than by a role rule in the filter chain —granular permissions
     * are the better model, since a moderator holds some of these and not others—
     * which makes this the only place a refused attempt can be witnessed. Before
     * 2.22.0 it was thrown and forgotten.
     *
     * <p>The audit write happens before the throw and outside this transaction's
     * fate: {@link com.serenity.forum.access.AuditService} opens its own, so a
     * refusal still leaves its row when the caller's transaction rolls back.
     */
    @Transactional(readOnly = true)
    public void require(ForumUser user, String key) {
        if (!has(user, key)) {
            rejections.recordPermissionDenied(user.getUsername(), key);
            throw new ForbiddenException("No tienes el permiso necesario: {0}", key);
        }
    }

    /**
     * Convenience lookup by username for controllers.
     */
    @Transactional(readOnly = true)
    public void require(String username, String key) {
        require(requireUser(username), key);
    }

    /**
     * The effective permission keys held by a member, for the admin console.
     */
    @Transactional(readOnly = true)
    public UserPermissionsDto effectiveFor(String username) {
        ForumUser user = requireUser(username);
        List<String> effective = PermissionCatalog.entries().stream()
                .filter(entry -> has(user, entry.key()))
                .map(UserPermissionInfoDto::key)
                .toList();
        List<PermissionOverrideDto> overrides = permissionRepository.findByUserId(user.getId()).stream()
                .map(stored -> new PermissionOverrideDto(stored.getPermission(), stored.isAllowed()))
                .toList();
        return new UserPermissionsDto(effective, overrides);
    }

    /**
     * Replaces the overrides of a member for the given keys and audits it.
     */
    @Transactional
    public void applyOverrides(String targetUsername, String adminUsername, List<PermissionGrant> grants) {
        ForumUser target = requireUser(targetUsername);
        for (PermissionGrant grant : grants) {
            if (!PermissionCatalog.exists(grant.permission())) {
                throw new NotFoundException("Permiso", grant.permission());
            }
            UserPermission stored = permissionRepository
                    .findByUserIdAndPermission(target.getId(), grant.permission())
                    .orElseGet(() -> {
                        UserPermission created = new UserPermission();
                        created.setUser(target);
                        created.setPermission(grant.permission());
                        return created;
                    });
            stored.setAllowed(grant.allowed());
            permissionRepository.save(stored);
        }
        String summary = grants.stream()
                .map(grant -> grant.permission() + (grant.allowed() ? " concedido" : " revocado"))
                .reduce((left, right) -> left + ", " + right)
                .orElse("");
        moderationService.log(adminUsername, ModAction.PERMISSION_CHANGE, "USUARIO", targetUsername, summary);
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}
