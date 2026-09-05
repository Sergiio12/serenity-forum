package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Payload used by members to report a message to the moderation team.
 */
public record CreateReportRequest(
        @NotNull
        Long postId,

        @NotBlank
        @Size(max = 400)
        String reason,

        @Size(max = 20)
        String category) {
}
