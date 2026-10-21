package com.serenity.forum.siteconfig;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Payload administrators send to update the board configuration.
 *
 * @param siteName         the board name shown in the header and footer
 * @param tagline          short description under the board name
 * @param registrationOpen whether new accounts may register
 * @param rulesText        custom community rules; blank keeps the built-in ones
 * @param accessMode       PUBLIC (open reading) or PRIVATE (login required)
 * @param contactEmail     address a locked-out person can write to (ADR 0037); blank hides it
 */
public record UpdateSiteConfigRequest(
        @NotBlank
        @Size(max = 60, message = "el nombre del foro no puede superar los 60 caracteres")
        String siteName,

        @Size(max = 140, message = "el lema no puede superar los 140 caracteres")
        String tagline,

        @NotNull(message = "indica si el registro está abierto o cerrado")
        Boolean registrationOpen,

        @Size(max = 2000, message = "las normas no pueden superar los 2000 caracteres")
        String rulesText,

        @NotBlank(message = "indica el modo de acceso: PUBLIC o PRIVATE")
        String accessMode,

        @Email(message = "la dirección de contacto no tiene un formato válido")
        @Size(max = 120, message = "la dirección de contacto no puede superar los 120 caracteres")
        String contactEmail) {
}
