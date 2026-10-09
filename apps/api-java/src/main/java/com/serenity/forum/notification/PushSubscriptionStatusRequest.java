package com.serenity.forum.notification;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Opaque browser endpoint used to answer whether this exact device belongs to
 * the authenticated member. It deliberately does not accept browser keys.
 */
public record PushSubscriptionStatusRequest(@NotBlank @Size(max = 2048) String endpoint) {
}
