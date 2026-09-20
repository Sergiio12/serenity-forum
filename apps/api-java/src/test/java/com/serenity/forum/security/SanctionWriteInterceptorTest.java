package com.serenity.forum.security;

import com.serenity.forum.auth.AuthenticatedMember;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.method.HandlerMethod;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * The suspension closes writes by default: what stays open is a short, named
 * list, and everything else —including the endpoints that were simply forgotten
 * when the sanction was enforced service by service— is refused.
 */
@ExtendWith(MockitoExtension.class)
class SanctionWriteInterceptorTest {

    private static final long MEMBER_ID = 7L;
    private static final String REASON = "publicar fuera de tema";

    private final UserRepository users = mock(UserRepository.class);
    private final HandlerMethod handler = mock(HandlerMethod.class);
    private final SanctionWriteInterceptor interceptor = new SanctionWriteInterceptor(users);

    @AfterEach
    void clearsTheContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void readsPassWithoutTouchingTheDatabase() {
        assertThat(interceptor.preHandle(request("GET", "/api/threads/4"), response(), handler)).isTrue();

        verifyNoInteractions(users);
    }

    @Test
    void anonymousWritesAreLeftToAuthorization() {
        assertThat(interceptor.preHandle(request("POST", "/api/threads/4/posts"), response(), handler)).isTrue();

        verifyNoInteractions(users);
    }

    @Test
    void resourcesThatAreNotAHandlerAreLeftAlone() {
        signIn(Role.MEMBER);

        assertThat(interceptor.preHandle(request("POST", "/api/threads/4/posts"), response(), new Object())).isTrue();

        verifyNoInteractions(users);
    }

    @Test
    void writesOfAnUnsanctionedMemberPass() {
        signIn(Role.MEMBER);
        when(users.findById(MEMBER_ID)).thenReturn(Optional.of(member(Role.MEMBER, false)));

        assertThat(interceptor.preHandle(request("POST", "/api/posts/4/react"), response(), handler)).isTrue();
    }

    @Test
    void administratorsAreNotStoppedByASanction() {
        signIn(Role.ADMIN);
        when(users.findById(MEMBER_ID)).thenReturn(Optional.of(member(Role.ADMIN, true)));

        assertThat(interceptor.preHandle(request("POST", "/api/moderation/users/nube/ban"), response(), handler))
                .isTrue();
    }

    @Test
    void suspendedMemberCannotWriteOutsideTheSanctionChannel() {
        signIn(Role.MEMBER);
        when(users.findById(MEMBER_ID)).thenReturn(Optional.of(member(Role.MEMBER, true)));

        assertThatThrownBy(() -> interceptor.preHandle(request("POST", "/api/posts/4/react"), response(), handler))
                .isInstanceOf(ForbiddenException.class)
                .hasMessageContaining("suspendida")
                .hasMessageContaining(REASON);
    }

    @Test
    void suspendedStaffLosesTheModerationWrites() {
        signIn(Role.STAFF);
        when(users.findById(MEMBER_ID)).thenReturn(Optional.of(member(Role.STAFF, true)));

        assertThatThrownBy(() -> interceptor.preHandle(request("POST", "/api/moderation/users/nube/ban"),
                response(), handler)).isInstanceOf(ForbiddenException.class);
    }

    @Test
    void suspendedMemberKeepsTheAppealTheAccountHygieneAndTheShell() {
        signIn(Role.MEMBER);
        when(users.findById(MEMBER_ID)).thenReturn(Optional.of(member(Role.MEMBER, true)));

        for (String route : List.of("/api/appeals", "/api/auth/change-password", "/api/auth/logout-sessions",
                "/api/auth/2fa/setup", "/api/notifications/read-all", "/api/notifications/9/read",
                "/api/notifications/stream-ticket", "/api/presence/ping")) {
            assertThat(interceptor.preHandle(request("POST", route), response(), handler))
                    .as("la ruta %s sigue abierta durante la suspensión", route)
                    .isTrue();
        }
    }

    @Test
    void theAppealListDoesNotOpenTheStaffConsoleByPrefix() {
        signIn(Role.MEMBER);
        when(users.findById(MEMBER_ID)).thenReturn(Optional.of(member(Role.MEMBER, true)));

        // "/api/appeals" is the member's own channel; the staff console lives
        // under "/api/moderation/appeals" and must not inherit it.
        assertThatThrownBy(() -> interceptor.preHandle(request("POST", "/api/moderation/appeals/3/resolve"),
                response(), handler)).isInstanceOf(ForbiddenException.class);
    }

    private static ForumUser member(Role role, boolean banned) {
        ForumUser user = new ForumUser();
        user.setUsername("nube_tinta");
        user.setRole(role);
        user.setBanned(banned);
        user.setBanReason(banned ? REASON : null);
        return user;
    }

    private static void signIn(Role role) {
        AuthenticatedMember principal = new AuthenticatedMember(MEMBER_ID, "nube_tinta", "hash",
                List.of(new SimpleGrantedAuthority("ROLE_" + role.name())));
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    private static MockHttpServletRequest request(String method, String uri) {
        MockHttpServletRequest request = new MockHttpServletRequest(method, uri);
        request.setRemoteAddr("203.0.113.7");
        return request;
    }

    private static MockHttpServletResponse response() {
        return new MockHttpServletResponse();
    }
}
