package com.serenity.forum.auth;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

/** Re-proves the credentials of an open session with a passkey assertion (S-56). */
public record ReauthPasskeyRequest(
        @NotNull(message = "Falta la credencial.") @Valid PasskeyAssertionRequest.Credential credential) {
}
