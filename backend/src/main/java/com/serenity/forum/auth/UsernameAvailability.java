package com.serenity.forum.auth;

/**
 * Result of checking whether a username can be registered. The username is
 * the member's one public identity across the whole forum (posts, likes,
 * sanctions...), so availability is verified live while typing.
 */
public record UsernameAvailability(boolean available, String reason) {
}
