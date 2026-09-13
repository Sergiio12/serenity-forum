package com.serenity.forum.moderation;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/**
 * Payload for silencing a member for a bounded period.
 */
public record MuteRequest(
        @Min(1)
        @Max(8760)
        int hours,

        @Size(max = 400)
        String reason) {
}
