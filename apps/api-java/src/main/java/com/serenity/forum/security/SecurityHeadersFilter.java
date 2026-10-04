package com.serenity.forum.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Hardening headers on every API response: the API only ever serves JSON, so
 * it must never be framed, sniffed, cached or given more browser powers than
 * none at all. Written as a plain filter — no extra machinery needed.
 */
@Component
public class SecurityHeadersFilter extends OncePerRequestFilter {

    /** A year of HSTS with the subdomains included; preload is a one-way door and stays out. */
    private static final String STRICT_TRANSPORT_SECURITY = "max-age=31536000; includeSubDomains";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        if (overTls(request)) {
            response.setHeader("Strict-Transport-Security", STRICT_TRANSPORT_SECURITY);
        }
        if (request.getRequestURI().startsWith("/api/auth/")
                || "/api/health".equals(request.getRequestURI())
                || request.getRequestURI().startsWith("/api/health/")
                || request.getHeader("Authorization") != null) {
            // Stateless member reads/writes carry the bearer in this header.
            // Never let a browser or intermediary retain a response that may
            // depend on the account, including an apparently public route.
            response.setHeader("Cache-Control", "no-store");
        }
        filterChain.doFilter(request, response);
    }

    /**
     * Whether the member's connection was encrypted. The API sits behind a proxy
     * that terminates TLS, so the request looks plain here even when it was not,
     * and the proxy's word about the public scheme is what decides. Over plain
     * HTTP the header stays out: no browser honours it there, and a board with no
     * proxy in front has no reason to send it.
     */
    private static boolean overTls(HttpServletRequest request) {
        return request.isSecure() || "https".equalsIgnoreCase(request.getHeader("X-Forwarded-Proto"));
    }
}
