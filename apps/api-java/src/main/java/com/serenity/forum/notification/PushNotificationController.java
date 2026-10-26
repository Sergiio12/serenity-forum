package com.serenity.forum.notification;

import com.serenity.forum.security.PostingRateGuard;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Authenticated Web Push capability and subscription endpoints.
 */
@RestController
@RequestMapping("/api/notifications/push")
public class PushNotificationController {

    private final PushSubscriptionService subscriptions;
    private final PostingRateGuard flood;

    public PushNotificationController(PushSubscriptionService subscriptions, PostingRateGuard flood) {
        this.subscriptions = subscriptions;
        this.flood = flood;
    }

    /** Returns the public VAPID key and the current browser state. */
    @GetMapping("/config")
    public PushConfigDto config(@AuthenticationPrincipal UserDetails principal) {
        return subscriptions.config(principal.getUsername());
    }

    /** Registers or rotates the current browser's push endpoint. */
    @PutMapping("/subscription")
    @ResponseStatus(HttpStatus.CREATED)
    public PushConfigDto subscribe(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody PushSubscriptionRequest request) {
        flood.checkPushSubscription(principal.getUsername());
        return subscriptions.subscribe(principal.getUsername(), request);
    }

    /**
     * Checks the exact endpoint held by this browser, without disclosing other
     * devices or other members' subscriptions.
     */
    @PostMapping("/subscription/status")
    public PushSubscriptionStatusDto status(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody PushSubscriptionStatusRequest request) {
        return new PushSubscriptionStatusDto(
                subscriptions.isSubscribed(principal.getUsername(), request.endpoint()));
    }

    /** Revokes the endpoint on this browser. */
    @DeleteMapping("/subscription")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unsubscribe(@AuthenticationPrincipal UserDetails principal,
            @RequestParam String endpoint) {
        subscriptions.unsubscribe(principal.getUsername(), endpoint);
    }
}
