package com.serenity.forum.security;

import java.time.Instant;

/**
 * The six digits an authenticator app would show right now for a secret, for
 * tests outside this package (the decoder hook is package-private on purpose).
 */
public final class TotpCodes {

    private TotpCodes() {
    }

    public static String now(TotpService totp, String secret) {
        return totp.codeText(totp.base32DecodeForTests(secret), Instant.now().getEpochSecond() / 30L);
    }
}
