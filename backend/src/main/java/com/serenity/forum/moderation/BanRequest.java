package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for suspending a member account.
 */
public record BanRequest(
        @NotBlank
        @Size(max = 400)
        String reason) {
}
