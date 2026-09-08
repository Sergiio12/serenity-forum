package com.serenity.forum.user;

import jakarta.validation.constraints.Size;

/**
 * Payload for updating the logged-in member's own profile.
 */
public record UpdateProfileRequest(
        @Size(max = 500, message = "la biografía no puede superar los 500 caracteres")
        String bio,

        @Size(max = 100, message = "la ubicación no puede superar los 100 caracteres")
        String location,

        @Size(max = 300, message = "la firma no puede superar los 300 caracteres")
        String signature,

        @jakarta.validation.constraints.Pattern(regexp = "^$|^\\d{4}-\\d{2}-\\d{2}$",
                message = "la fecha de nacimiento debe tener el formato yyyy-MM-dd")
        String birthDate,

        @jakarta.validation.constraints.Pattern(regexp = "^$|MALE|FEMALE|OTHER",
                message = "el género indicado no es válido")
        String gender) {
}
