package com.serenity.forum.auth;

import com.serenity.forum.user.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * Authenticates requests carrying a {@code Authorization: Bearer <jwt>} header.
 */
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private static final String BEARER_PREFIX = "Bearer ";
    private static final Duration LAST_SEEN_UPDATE_INTERVAL = Duration.ofMinutes(5);

    private final JwtService jwtService;
    private final AppUserDetailsService userDetailsService;
    private final UserRepository userRepository;

    public JwtAuthenticationFilter(JwtService jwtService, AppUserDetailsService userDetailsService,
            UserRepository userRepository) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.userRepository = userRepository;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        extractToken(request).flatMap(jwtService::parseClaims)
                .ifPresent(claims -> authenticate(claims.username(), claims.tokenVersion()));
        filterChain.doFilter(request, response);
    }

    private Optional<String> extractToken(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith(BEARER_PREFIX)) {
            return Optional.of(header.substring(BEARER_PREFIX.length()));
        }
        return Optional.empty();
    }

    private void authenticate(String username, int tokenVersion) {
        UserDetails userDetails;
        try {
            userDetails = userDetailsService.loadUserByUsername(username);
        } catch (UsernameNotFoundException absent) {
            // Deleted accounts keep their token but hold no authority: the
            // request simply continues as anonymous.
            return;
        }
        // The database owns the validity of the session: a token issued
        // before a password change (older token version) no longer counts.
        Integer liveVersion = userRepository.findByUsername(username)
                .map(user -> (Integer) user.getTokenVersion()).orElse(null);
        if (liveVersion == null || liveVersion != tokenVersion) {
            return;
        }
        if (SecurityContextHolder.getContext().getAuthentication() != null) {
            return;
        }
        UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(userDetails,
                null, userDetails.getAuthorities());
        authentication.setDetails(new WebAuthenticationDetailsSource());
        SecurityContextHolder.getContext().setAuthentication(authentication);
        touchLastSeen(username);
    }

    private void touchLastSeen(String username) {
        userRepository.findByUsername(username).ifPresent(user -> {
            if (user.getLastSeenAt().isBefore(Instant.now().minus(LAST_SEEN_UPDATE_INTERVAL))) {
                user.setLastSeenAt(Instant.now());
                userRepository.save(user);
            }
        });
    }
}
