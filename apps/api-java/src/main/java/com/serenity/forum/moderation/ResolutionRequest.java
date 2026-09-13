package com.serenity.forum.moderation;

import jakarta.validation.constraints.Size;

/**
 * Optional explanation attached when a report is resolved or dismissed.
 */
public record ResolutionRequest(
        @Size(max = 400)
        String note) {
}
