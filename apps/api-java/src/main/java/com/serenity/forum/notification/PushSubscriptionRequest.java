package com.serenity.forum.notification;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Standard browser PushSubscription shape, kept explicit at the REST edge so
 * the server never accepts arbitrary JSON or stores a secret outside the two
 * protocol key fields.
 */
public record PushSubscriptionRequest(
        @NotBlank @Size(max = 2048) String endpoint,
        @NotNull @Valid Keys keys) {

    /** The p256dh public key and auth secret supplied by the browser. */
    public record Keys(
            @NotBlank @Size(max = 200) String p256dh,
            @NotBlank @Size(max = 100) String auth) {
    }
}
