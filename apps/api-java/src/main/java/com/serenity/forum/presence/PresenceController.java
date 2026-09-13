package com.serenity.forum.presence;

import jakarta.validation.Valid;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Presence endpoints: the who-is-online summary and the "viewing" heartbeat.
 */
@RestController
@RequestMapping("/api/presence")
public class PresenceController {

    private static final String DEFAULT_LIMIT = "60";

    private final PresenceService presence;

    public PresenceController(PresenceService presence) {
        this.presence = presence;
    }

    /**
     * Heartbeat: records the section the logged-in member is viewing right now.
     */
    @PostMapping("/ping")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void ping(@AuthenticationPrincipal UserDetails principal, @Valid @RequestBody PingRequest request) {
        presence.ping(principal.getUsername(), request.section());
    }

    /**
     * The members online right now with totals, for the page and the widget.
     */
    @GetMapping("/online")
    public PresenceSummaryDto online(@RequestParam(defaultValue = DEFAULT_LIMIT) int limit) {
        return presence.summary(limit);
    }
}
