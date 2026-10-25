package com.serenity.forum.auth;

import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.UserRepository;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetails;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * The filter runs on every authenticated request, so two of its properties are
 * worth pinning even though the outside world cannot see them: one database
 * lookup decides the whole session —instead of three— and the security context
 * receives the real details of the request, not the factory that builds them.
 */
@ExtendWith(MockitoExtension.class)
class JwtAuthenticationFilterTest {

    private static final String USERNAME = "nube_tinta";
    private static final String TOKEN = "cabecera.cuerpo.firma";
    private static final String ADDRESS = "203.0.113.9";

    private final JwtService jwtService = mock(JwtService.class);
    private final AppUserDetailsService userDetailsService = mock(AppUserDetailsService.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final JwtAuthenticationFilter filter =
            new JwtAuthenticationFilter(jwtService, userDetailsService, userRepository);

    @AfterEach
    void clearsTheContext() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void authenticatesWithOneLookupAndTheRealRequestDetails() throws Exception {
        ForumUser user = member(3);
        tokenSays(3);
        when(userRepository.findByUsername(USERNAME)).thenReturn(Optional.of(user));
        UserDetails principal = principal(user);
        when(userDetailsService.toDetails(user)).thenReturn(principal);

        filter.doFilter(request(TOKEN), new MockHttpServletResponse(), chain());

        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        assertThat(authentication).isNotNull();
        assertThat(authentication.getPrincipal()).isSameAs(principal);
        assertThat(authentication.getAuthorities())
                .extracting(GrantedAuthority::getAuthority)
                .containsExactly("ROLE_MEMBER");
        assertThat(authentication.getDetails()).isInstanceOf(WebAuthenticationDetails.class);
        assertThat(((WebAuthenticationDetails) authentication.getDetails()).getRemoteAddress())
                .isEqualTo(ADDRESS);
        verify(userRepository, times(1)).findByUsername(USERNAME);
        verify(userRepository, never()).save(any());
    }

    @Test
    void tokenOfAnOlderVersionLeavesTheRequestAnonymous() throws Exception {
        ForumUser user = member(4);
        tokenSays(3);
        when(userRepository.findByUsername(USERNAME)).thenReturn(Optional.of(user));

        filter.doFilter(request(TOKEN), new MockHttpServletResponse(), chain());

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verify(userDetailsService, never()).toDetails(any());
    }

    @Test
    void deletedMemberLeavesTheRequestAnonymous() throws Exception {
        tokenSays(3);
        when(userRepository.findByUsername(USERNAME)).thenReturn(Optional.empty());

        filter.doFilter(request(TOKEN), new MockHttpServletResponse(), chain());

        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
        verifyNoInteractions(userDetailsService);
    }

    @Test
    void alreadyAuthenticatedRequestIsNotLookedUpAgain() throws Exception {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("quien_sea", null, List.of()));

        filter.doFilter(request(TOKEN), new MockHttpServletResponse(), chain());

        verifyNoInteractions(jwtService, userRepository);
    }

    @Test
    void requestWithoutTokenTouchesNothing() throws Exception {
        filter.doFilter(request(null), new MockHttpServletResponse(), chain());

        verifyNoInteractions(jwtService, userRepository, userDetailsService);
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();
    }

    @Test
    void refreshesThePresenceStampOnlyWhenItWentStale() throws Exception {
        ForumUser user = member(3);
        user.setLastSeenAt(Instant.now().minus(10, ChronoUnit.MINUTES));
        tokenSays(3);
        when(userRepository.findByUsername(USERNAME)).thenReturn(Optional.of(user));
        when(userDetailsService.toDetails(user)).thenReturn(principal(user));

        filter.doFilter(request(TOKEN), new MockHttpServletResponse(), chain());

        // In place, never through save(): saving stamped the member as the
        // last editor of their own row and opened an audit revision per refresh.
        verify(userRepository, times(1)).touchLastSeen(eq(user.getId()), any(Instant.class));
        verify(userRepository, never()).save(any());
        assertThat(user.getLastSeenAt()).isAfter(Instant.now().minusSeconds(60));
    }

    private void tokenSays(int tokenVersion) {
        when(jwtService.parseClaims(TOKEN))
                .thenReturn(Optional.of(new JwtService.SessionClaims(USERNAME, tokenVersion,
                        java.time.Instant.now(), false)));
    }

    private static ForumUser member(int tokenVersion) {
        ForumUser user = new ForumUser();
        user.setUsername(USERNAME);
        user.setPasswordHash("hash-irrelevante");
        user.setRole(Role.MEMBER);
        user.setTokenVersion(tokenVersion);
        user.setLastSeenAt(Instant.now());
        return user;
    }

    private static UserDetails principal(ForumUser user) {
        return new AuthenticatedMember(user.getId(), user.getUsername(), user.getPasswordHash(),
                List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().name())));
    }

    private static MockHttpServletRequest request(String token) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/auth/me");
        request.setRemoteAddr(ADDRESS);
        if (token != null) {
            request.addHeader("Authorization", "Bearer " + token);
        }
        return request;
    }

    private static FilterChain chain() {
        return (forwarded, response) -> {
            // The chain simply continues; nothing to assert on the way out.
        };
    }
}
