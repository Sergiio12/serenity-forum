package com.serenity.forum.notification;

import java.time.Instant;

/**
 * Rendered notification for the bell dropdown and the notifications page.
 */
public record NotificationDto(long id, String actorUsername, String type, Long threadId, String threadKey, String threadTitle,
        String message, boolean read, Instant createdAt) {
}
