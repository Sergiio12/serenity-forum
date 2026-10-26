package com.serenity.forum.security.webauthn;

/**
 * A credential that does not verify. The message names the check that
 * failed, for the log and the security trail; the client only ever learns
 * that the key was refused, never which byte was wrong.
 */
public class WebAuthnException extends RuntimeException {

    public WebAuthnException(String reason) {
        super(reason);
    }
}
