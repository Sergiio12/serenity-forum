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

    /**
     * Browser powers the API never needs. Listed one by one because the policy
     * has no "deny everything" shorthand; these are the features a page could
     * otherwise be delegated through a response of ours.
     */
    static final String PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), "
            + "accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=()";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
        response.setHeader("Permissions-Policy", PERMISSIONS_POLICY);
        // Nothing of the API is meant to be embedded by another origin: not as
        // an image (avatars), not as a script, not as a document. CORP refuses
        // the no-cors loads that CORS does not cover, COOP keeps any window
        // that opened an API URL out of reach of its opener, and the Flash-era
        // policy file is declared absent instead of left to be guessed.
        response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        response.setHeader("X-Permitted-Cross-Domain-Policies", "none");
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
