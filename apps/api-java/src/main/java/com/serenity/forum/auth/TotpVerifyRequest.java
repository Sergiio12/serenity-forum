package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;

/** Second-factor step: the pending challenge plus the six-digit code. */
public record TotpVerifyRequest(
        @NotBlank
        String challengeToken,

        @NotBlank
        String code) {
}
