package com.serenity.forum.auth;

import com.serenity.forum.user.SelfDto;

/**
 * Response returned after a successful registration or login.
 */
public record AuthResponse(String token, SelfDto user) {
}
