package com.serenity.forum.auth;

/**
 * The Base32 secret and the otpauth URI shown once when the member sets the
 * second factor up. The secret is never returned again afterwards.
 */
public record TotpSetupResponse(String secret, String otpauthUri) {
}
