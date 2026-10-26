package com.serenity.forum.auth;

import jakarta.validation.constraints.NotBlank;

/** Asks for the assertion options of a pending second-factor challenge. */
public record PasskeyChallengeRequest(@NotBlank(message = "Falta el desafío.") String challengeToken) {
}
