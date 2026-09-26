package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;

/**
 * Payload of the login endpoint.
 *
 * @param identifier the username or the email of the account
 * @param password   the plain password, verified against the BCrypt hash
 * @param remember   when true the session lives ~30 days instead of ~24 hours
 * @param totp       the six-digit second-factor code, only when the account has TOTP
 */
public record LoginRequest(
        @NotBlank
        @jakarta.validation.constraints.Size(max = 120,
                message = "el identificador no puede superar los 120 caracteres")
        String identifier,

        @NotBlank
        String password,

        Boolean remember,

        String totp) {

    /**
     * The effective remember-me flag, defaulting to a normal session.
     */
    public boolean rememberMe() {
        return Boolean.TRUE.equals(remember);
    }
}
