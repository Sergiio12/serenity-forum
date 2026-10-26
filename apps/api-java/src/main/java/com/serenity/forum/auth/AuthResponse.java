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
 *
 * <p>{@code emailVerificationPending} is the third shape (ADR 0035): the
 * registration was taken but the person must open the link in their mailbox
 * before anything else happens.</p>
 */
public record AuthResponse(String token, SelfDto user, boolean totpRequired, String challengeToken,
                           String passwordAdvice, boolean emailVerificationPending, SecondFactor secondFactor) {

    /**
     * Which second factors the challenged account can answer with (ADR 0043):
     * the client offers the code field, the passkey button or both.
     * {@code totpRequired} stays true for any of them, for the clients that
     * only know the code.
     */
    public record SecondFactor(boolean totp, boolean passkey) {
    }

    public AuthResponse(String token, SelfDto user) {
        this(token, user, false, null, null, false, null);
    }

    public AuthResponse(String token, SelfDto user, String passwordAdvice) {
        this(token, user, false, null, passwordAdvice, false, null);
    }

    /** The second-factor challenge: no session yet, the advice travels with it. */
    public static AuthResponse challenge(String challengeToken, SecondFactor secondFactor) {
        return new AuthResponse(null, null, true, challengeToken, null, false, secondFactor);
    }

    /**
     * The sign-up is waiting for the mailbox (ADR 0035): no session, no user,
     * and the same answer whether the address was free or already taken.
     */
    public static AuthResponse pendingEmail() {
        return new AuthResponse(null, null, false, null, null, true, null);
    }
}
