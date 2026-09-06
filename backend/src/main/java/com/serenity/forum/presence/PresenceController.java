package com.serenity.forum.presence;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Presence endpoints: the who-is-online summary.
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
     * The members online right now with totals, for the page and the widget.
     */
    @GetMapping("/online")
    public PresenceSummaryDto online(@RequestParam(defaultValue = DEFAULT_LIMIT) int limit) {
        return presence.summary(limit);
    }
}
