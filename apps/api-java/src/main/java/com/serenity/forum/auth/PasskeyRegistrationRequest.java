package com.serenity.forum.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * The result of {@code navigator.credentials.create()} serialised with
 * {@code PublicKeyCredential.toJSON()} (base64url fields), plus the name the
 * member gives the key.
 */
public record PasskeyRegistrationRequest(
        @NotBlank(message = "Ponle un nombre a la llave.")
        @Size(max = 60, message = "El nombre de la llave no puede superar 60 caracteres.")
        String label,
        @NotNull(message = "Falta la credencial.") @Valid Credential credential) {

    /** {@code {id, rawId, type, response: {clientDataJSON, attestationObject, transports}}}. */
    public record Credential(
            @NotBlank(message = "Falta la credencial.") String id,
            String type,
            @NotNull(message = "Falta la credencial.") @Valid Response response) {
    }

    /** {@code AuthenticatorAttestationResponse} as JSON: both fields base64url. */
    public record Response(
            @NotBlank(message = "Falta la credencial.") String clientDataJSON,
            @NotBlank(message = "Falta la credencial.") String attestationObject,
            List<String> transports) {
    }
}
