package com.serenity.forum.user;

import jakarta.validation.constraints.Size;

/**
 * Payload for updating the logged-in member's own profile.
 */
public record UpdateProfileRequest(
        @Size(max = 500, message = "la biografía no puede superar los 500 caracteres")
        String bio) {
}
