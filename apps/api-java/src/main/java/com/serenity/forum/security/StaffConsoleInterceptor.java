package com.serenity.forum.security;

import com.serenity.forum.auth.AuthenticatedMember;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.config.PublicRoutes;
import com.serenity.forum.moderation.UserPermissionRepository;
import com.serenity.forum.user.Role;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

/**
 * The perimeter of the staff consoles ({@link PublicRoutes#STAFF_PREFIXES}),
 * S-27. Every handler under them asks for its granular permission, but it
 * does so <em>inside</em> the handler: a plain member sending an empty body
 * used to get the validation errors of a staff form before the permission
 * check said no, and a controller added tomorrow without its
 * {@code require(...)} would be an escalation nobody tested. This runs
 * before argument binding and lets through only who can possibly hold a
 * console permission: STAFF and ADMIN by role, or a member with at least one
 * delegated grant ({@code PermissionCatalog} lets an administrator hand a
 * single permission to someone who is not staff). The refusal is recorded
 * like any other permission denial.
 */
@Component
public class StaffConsoleInterceptor implements HandlerInterceptor {

    static final String DENIED_KEY = "consola del equipo";
    private static final String STAFF_AUTHORITY = "ROLE_" + Role.STAFF;
    private static final String ADMIN_AUTHORITY = "ROLE_" + Role.ADMIN;

    private final UserPermissionRepository permissions;
    private final AuthRejectionAuditor rejections;

    public StaffConsoleInterceptor(UserPermissionRepository permissions, AuthRejectionAuditor rejections) {
        this.permissions = permissions;
        this.rejections = rejections;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (!(handler instanceof HandlerMethod)) {
            return true;
        }
        Authentication session = SecurityContextHolder.getContext().getAuthentication();
        if (session == null || !(session.getPrincipal() instanceof AuthenticatedMember member)) {
            // The security chain already demands a session here; anything else is its 401.
            return true;
        }
        boolean staffByRole = session.getAuthorities().stream().map(Object::toString)
                .anyMatch(authority -> authority.equals(STAFF_AUTHORITY) || authority.equals(ADMIN_AUTHORITY));
        if (staffByRole || permissions.existsByUserIdAndAllowedTrue(member.getId())) {
            return true;
        }
        rejections.recordPermissionDenied(member.getUsername(), DENIED_KEY);
        throw new ForbiddenException("No tienes acceso a las consolas del equipo.");
    }
}
