package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload used by members to report content to the moderation team. Exactly
 * one target must be present: a forum message ({@code postId}) or a profile
 * wall post ({@code profilePostId}).
 */
public record CreateReportRequest(
        Long postId,

        Long profilePostId,

        @NotBlank
        @Size(max = 400)
        String reason,

        @Size(max = 20)
        String category) {
}
