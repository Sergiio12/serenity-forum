package com.serenity.forum.stats;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Site statistics endpoints.
 */
@RestController
@RequestMapping("/api/stats")
public class StatsController {

    private final StatsService statsService;

    public StatsController(StatsService statsService) {
        this.statsService = statsService;
    }

    /**
     * Returns the global totals of the community.
     */
    @GetMapping
    public SiteStatsDto totals() {
        return statsService.siteTotals();
    }
}
