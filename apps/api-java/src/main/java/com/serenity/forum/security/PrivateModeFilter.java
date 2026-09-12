package com.serenity.forum.security;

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

    /** Bootstrap paths that stay reachable while the board is closed. */
    private static final Set<String> OPEN_PATHS = Set.of("/api/auth/", "/api/site", "/api/health");

    private final SiteConfigService siteConfig;

    public PrivateModeFilter(SiteConfigService siteConfig) {
        this.siteConfig = siteConfig;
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
                || OPEN_PATHS.stream().anyMatch(prefix -> path.equals(prefix) || path.startsWith(prefix));
        if (!open) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/problem+json");
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write("{\"title\":\"Foro privado\",\"status\":401,"
                    + "\"detail\":\"Este foro es privado: inicia sesión para entrar.\"}");
            return;
        }
        filterChain.doFilter(request, response);
    }
}
