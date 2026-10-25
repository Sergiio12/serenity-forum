package com.serenity.forum.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * Second step of a sign-in with a passkey: the login challenge token plus the
 * result of {@code navigator.credentials.get()} serialised with
 * {@code PublicKeyCredential.toJSON()}.
 */
public record PasskeyAssertionRequest(
        @NotBlank(message = "Falta el desafío.") String challengeToken,
        @NotNull(message = "Falta la credencial.") @Valid Credential credential) {

    /** {@code {id, response}}: the base64url credential id and the assertion response. */
    public record Credential(
            @NotBlank(message = "Falta la credencial.") String id,
            @NotNull(message = "Falta la credencial.") @Valid Response response) {
    }

    /** {@code AuthenticatorAssertionResponse} as JSON: every field base64url. */
    public record Response(
            @NotBlank(message = "Falta la credencial.") String clientDataJSON,
            @NotBlank(message = "Falta la credencial.") String authenticatorData,
            @NotBlank(message = "Falta la credencial.") String signature,
            String userHandle) {
    }
}
