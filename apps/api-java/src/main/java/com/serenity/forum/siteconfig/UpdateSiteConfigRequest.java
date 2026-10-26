package com.serenity.forum.siteconfig;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Payload administrators send to update the board configuration. The name,
 * the register switch and the access mode are always required; the texts are
 * optional with patch semantics: omitted ({@code null}) keeps the stored value,
 * an empty string clears it (S-49).
 *
 * @param siteName         the board name shown in the header and footer
 * @param tagline          short description under the board name; empty falls back to the default one
 * @param registrationOpen whether new accounts may register
 * @param rulesText        custom community rules; empty keeps the built-in ones
 * @param accessMode       PUBLIC (open reading) or PRIVATE (login required); anything else is refused
 *                         rather than silently read as PUBLIC (S-102)
 * @param contactEmail     address a locked-out person can write to (ADR 0037); empty hides it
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
        @Pattern(regexp = "PUBLIC|PRIVATE", message = "indica el modo de acceso: PUBLIC o PRIVATE")
        String accessMode,

        @Email(message = "la dirección de contacto no tiene un formato válido")
        @Size(max = 120, message = "la dirección de contacto no puede superar los 120 caracteres")
        String contactEmail) {
}
