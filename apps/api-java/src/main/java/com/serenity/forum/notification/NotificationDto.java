package com.serenity.forum.notification;

import java.time.Instant;

/**
 * Rendered notification for the bell dropdown and the notifications page.
 *
 * <p>{@code postKey} names the message the event happened on (a reply, a
 * reaction, a mention, a solution) so the client can open the thread on the
 * right page; it is null for events that happen elsewhere or on a message that
 * no longer exists. {@code targetProfileUsername} names the wall for a
 * profile post, reply, reaction or mention; legacy rows may leave it null.
 */
public record NotificationDto(long id, String actorUsername, String type, Long threadId, String threadKey,
        Long postId, String postKey, String threadTitle, String message, boolean read, Instant createdAt,
        String targetProfileUsername) {
}
