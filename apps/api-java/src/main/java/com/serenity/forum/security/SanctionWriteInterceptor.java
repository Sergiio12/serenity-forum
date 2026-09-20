package com.serenity.forum.security;

import com.serenity.forum.auth.AuthenticatedMember;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Closes every write of a suspended member in one place.
 *
 * <p>The suspension used to be enforced where somebody remembered to call
 * {@link WriteAccess}: four services, covering threads, messages, conversations
 * and the wall. Everything else stayed open, so a suspended account could keep
 * reacting to messages, following members, editing the biography and signature
 * that the whole forum reads, and recording moods on its profile —through the
 * API, which is exactly what the interface hides behind the suspension gate.</p>
 *
 * <p>The rule is now denial by default: a mutation from a suspended member is
 * refused unless it belongs to the short list below, and a new endpoint is
 * covered the day it is written instead of the day somebody remembers. Reads
 * are untouched —the gate lets the member see why they are suspended— and
 * silence keeps its own, narrower rule: a silenced member cannot publish, but
 * is not cut off from the rest.</p>
 */
@Component
public class SanctionWriteInterceptor implements HandlerInterceptor {

    /**
     * Writes a suspended member keeps. The appeal is the whole point of the
     * sanction gate; the authentication prefix is account hygiene —password,
     * second factor, closing every session—; notifications and presence are what
     * the shell of the application keeps doing on its own, and refusing them
     * would fill the journal with rejections of a member who cannot act anyway.
     */
    private static final List<String> ALLOWED_WHILE_SUSPENDED = List.of(
            "/api/appeals",
            "/api/auth/",
            "/api/notifications/",
            "/api/presence/");

    /** Methods that read: the suspension closes writes, not the eyes. */
    private static final Set<String> READ_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");

    private final UserRepository users;

    public SanctionWriteInterceptor(UserRepository users) {
        this.users = users;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (READ_METHODS.contains(request.getMethod()) || !(handler instanceof HandlerMethod)) {
            return true;
        }
        Optional<AuthenticatedMember> member = currentMember();
        if (member.isEmpty()) {
            // Nobody is signed in: authorization, not sanctions, answers this one.
            return true;
        }
        Optional<ForumUser> account = users.findById(member.get().getId());
        if (account.isEmpty() || account.get().isAdmin() || !account.get().isBanned()) {
            // Administrators are not sanctionable in practice, and the check has
            // to stay out of the way of whoever can lift it.
            return true;
        }
        if (isAllowedWhileSuspended(request.getRequestURI())) {
            return true;
        }
        WriteAccess.requireNotSuspended(account.get());
        return true;
    }

    private static Optional<AuthenticatedMember> currentMember() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return Optional.empty();
        }
        return authentication.getPrincipal() instanceof AuthenticatedMember member
                ? Optional.of(member)
                : Optional.empty();
    }

    /** The URI is either one of the allowed routes or lives under its prefix. */
    private static boolean isAllowedWhileSuspended(String uri) {
        return ALLOWED_WHILE_SUSPENDED.stream()
                .anyMatch(allowed -> uri.equals(allowed) || (allowed.endsWith("/") && uri.startsWith(allowed)));
    }
}
