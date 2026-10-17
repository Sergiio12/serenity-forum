package com.serenity.forum.auth;

import com.serenity.forum.user.SelfDto;

/**
 * Result of an authentication attempt. With the second factor disabled the
 * token comes straight away; with TOTP enabled the first step returns a
 * short-lived challenge instead of a session.
 *
 * <p>{@code passwordAdvice} is the gentle campaign of ADR 0031: when the
 * password that just opened the session would be refused today (it is on the
 * list of common passwords, or carries the member's own identity) the answer
 * says so, once, so the client can suggest a change. It never blocks: the
 * rules apply when a password is set, not when it is used. Values are
 * {@link PasswordPolicy#ADVICE_COMMON}, {@link PasswordPolicy#ADVICE_IDENTITY}
 * or {@code null}.</p>
 */
public record AuthResponse(String token, SelfDto user, boolean totpRequired, String challengeToken,
                           String passwordAdvice) {

    public AuthResponse(String token, SelfDto user) {
        this(token, user, false, null, null);
    }

    public AuthResponse(String token, SelfDto user, String passwordAdvice) {
        this(token, user, false, null, passwordAdvice);
    }

    /** The second-factor challenge: no session yet, the advice travels with it. */
    public static AuthResponse challenge(String challengeToken) {
        return new AuthResponse(null, null, true, challengeToken, null);
    }
}
