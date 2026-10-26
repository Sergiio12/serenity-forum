package com.serenity.forum.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.ProblemResponses;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.siteconfig.SiteConfigService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Locale;
import java.util.Set;

/**
 * The gate of the private board. When the administration switches the access
 * mode to PRIVATE, every endpoint except the authentication bootstrap (login,
 * register, public configuration, health) demands an authenticated session;
 * everyone else only ever sees 401. Runs after the JWT filter so a valid
 * token passes straight through.
 */
@Component
public class PrivateModeFilter extends OncePerRequestFilter {

    /** Bootstrap prefix that stays reachable while the board is closed. */
    private static final Set<String> OPEN_PREFIXES = Set.of("/api/auth/");

    /**
     * Bootstrap endpoints, matched whole and not as a prefix: a path that merely
     * starts like one of them —anything added later next to {@code /api/site}—
     * must not inherit a door it was never given.
     */
    private static final Set<String> OPEN_PATHS = Set.of("/api/site", "/api/health", "/api/health/ready",
            // A violation on the access screen must reach the server too (B-81).
            "/api/csp-report");

    private final SiteConfigService siteConfig;
    private final ObjectMapper objectMapper;
    private final ServerMessages messages;

    public PrivateModeFilter(SiteConfigService siteConfig, ObjectMapper objectMapper, ServerMessages messages) {
        this.siteConfig = siteConfig;
        this.objectMapper = objectMapper;
        this.messages = messages;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        Authentication session = SecurityContextHolder.getContext().getAuthentication();
        boolean authenticated = session != null && session.isAuthenticated()
                && !(session instanceof AnonymousAuthenticationToken);
        if (!siteConfig.isPrivate() || authenticated) {
            filterChain.doFilter(request, response);
            return;
        }
        String path = request.getRequestURI();
        boolean open = "OPTIONS".equals(request.getMethod())
                || OPEN_PATHS.contains(path)
                || OPEN_PREFIXES.stream().anyMatch(path::startsWith);
        if (!open) {
            // Mismo documento RFC 7807 que el resto de la API, con un título
            // propio porque aquí el motivo no es la sesión sino el modo privado.
            Locale locale = messages.localeOf(request);
            ProblemResponses.write(objectMapper, response, HttpServletResponse.SC_UNAUTHORIZED,
                    messages.translate("Foro privado", locale),
                    messages.translate("Este foro es privado: inicia sesión para entrar.", locale), path);
            return;
        }
        filterChain.doFilter(request, response);
    }
}
