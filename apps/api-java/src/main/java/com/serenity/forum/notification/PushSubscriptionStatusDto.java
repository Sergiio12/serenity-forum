package com.serenity.forum.notification;

/** Whether the supplied browser endpoint belongs to the authenticated member. */
public record PushSubscriptionStatusDto(boolean subscribed) {
}
