package com.serenity.forum.security;

import jakarta.servlet.http.HttpServletRequest;

/**
 * Resolves the origin address of a request. Behind the local dev proxy the
 * forwarded header carries the real client; a direct call falls back to the
 * TCP peer.
 */
public final class ClientIp {

    private ClientIp() {
        // Static helper.
    }

    /**
     * The best-effort client address of the request.
     */
    public static String of(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
