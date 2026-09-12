package com.serenity.forum.auth;

import com.serenity.forum.user.SelfDto;

/**
 * Result of an authentication attempt. With the second factor disabled the
 * token comes straight away; with TOTP enabled the first step returns a
 * short-lived challenge instead of a session.
 */
public record AuthResponse(String token, SelfDto user, boolean totpRequired, String challengeToken) {

    public AuthResponse(String token, SelfDto user) {
        this(token, user, false, null);
    }
}
