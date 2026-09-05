package com.serenity.forum.moderation;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for suspending a member account. A null {@code durationSeconds}
 * means permanent; otherwise the ban lasts up to one year.
 */
public record BanRequest(
        @NotBlank
        @Size(max = 400)
        String reason,

        @Min(1)
        @Max(31_536_000)
        Long durationSeconds) {
}
