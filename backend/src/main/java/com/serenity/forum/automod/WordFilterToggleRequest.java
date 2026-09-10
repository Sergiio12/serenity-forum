package com.serenity.forum.automod;

import jakarta.validation.constraints.NotNull;

/**
 * Payload to switch a rule on or off without deleting its history of hits.
 */
public record WordFilterToggleRequest(
        @NotNull(message = "Indica si el filtro queda activo.")
        Boolean enabled) {
}
