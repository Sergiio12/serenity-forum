package com.serenity.forum.auth;

import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/**
 * Authenticates requests carrying a {@code Authorization: Bearer <jwt>} header.
 *
 * <p>The signature only proves that the token was issued here; the database
 * still owns the session, so a single lookup decides everything: whether the
 * member exists, whether the token predates a password change and whether the
 * presence stamp is due. Doing it in one query instead of three matters
 * because this filter runs on every authenticated request.</p>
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
        // An earlier filter may have authenticated the request already; in that
        // case the token is not even parsed, let alone looked up.
        if (SecurityContextHolder.getContext().getAuthentication() == null) {
            extractToken(request).flatMap(jwtService::parseClaims)
                    .ifPresent(claims -> authenticate(claims, request));
        }
        filterChain.doFilter(request, response);
    }

    private Optional<String> extractToken(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith(BEARER_PREFIX)) {
            return Optional.of(header.substring(BEARER_PREFIX.length()));
        }
        return Optional.empty();
    }

    private void authenticate(JwtService.SessionClaims claims, HttpServletRequest request) {
        Optional<ForumUser> member = userRepository.findByUsername(claims.username());
        if (member.isEmpty()) {
            // Deleted accounts keep their token but hold no authority: the
            // request simply continues as anonymous.
            return;
        }
        ForumUser user = member.get();
        // A token issued before a password change (older token version) no
        // longer counts: revocation is immediate and needs no blacklist.
        if (user.getTokenVersion() != claims.tokenVersion()) {
            return;
        }
        UserDetails userDetails = userDetailsService.toDetails(user);
        UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(userDetails,
                null, userDetails.getAuthorities());
        authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        // When the credentials were last proven: the step-up gate reads it (S-56).
        request.setAttribute(com.serenity.forum.security.StepUp.ISSUED_AT_ATTRIBUTE, claims.issuedAt());
        request.setAttribute(com.serenity.forum.security.StepUp.REMEMBERED_ATTRIBUTE, claims.remembered());
        touchLastSeen(user);
    }

    /**
     * Refreshes the presence stamp at most once every five minutes, in place:
     * saving the entity stamped the member as the last editor of their own
     * row and opened an audit revision of the account on every refresh.
     */
    private void touchLastSeen(ForumUser user) {
        Instant now = Instant.now();
        if (user.getLastSeenAt().isBefore(now.minus(LAST_SEEN_UPDATE_INTERVAL))) {
            userRepository.touchLastSeen(user.getId(), now);
            user.setLastSeenAt(now);
        }
    }
}
