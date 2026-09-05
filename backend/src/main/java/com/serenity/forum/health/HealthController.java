package com.serenity.forum.health;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Minimal liveness endpoint for load balancers and smoke tests.
 */
@RestController
@RequestMapping("/api/health")
public class HealthController {

    /**
     * Returns the liveness status.
     */
    @GetMapping
    public Map<String, String> health() {
        return Map.of("status", "UP");
    }
}
