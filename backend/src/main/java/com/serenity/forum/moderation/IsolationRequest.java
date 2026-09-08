package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for isolating a member from interacting with another profile.
 */
public record IsolationRequest(
        @NotBlank
        @Size(max = 30)
        String target,

        @Size(max = 400)
        String reason) {
}
