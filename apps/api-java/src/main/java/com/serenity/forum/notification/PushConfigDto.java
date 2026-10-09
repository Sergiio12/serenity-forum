package com.serenity.forum.notification;

/**
 * Public capability response for the settings screen. The private VAPID key
 * and every subscription endpoint stay on the server; only the public key and
 * the caller's current state cross the API.
 */
public record PushConfigDto(boolean enabled, String publicKey, boolean subscribed) {
}
