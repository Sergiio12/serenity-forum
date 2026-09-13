package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload used by a sanctioned member to appeal their ban.
 */
public record AppealRequest(
        @NotBlank
        @Size(min = 10, max = 1000)
        String message) {
}
