package com.serenity.forum.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The scrape endpoint {@code GET /api/metrics}. It is an operator's door,
 * not a member's: it opens with a shared token from the environment, never
 * with a forum role (ADR 0007 keeps administrators and operators apart).
 * A blank token keeps the door closed —the route answers 404— which is the
 * right default for an installation nobody scrapes.
 */
@ConfigurationProperties(prefix = "serenity.metrics")
public record MetricsProperties(String token) {

    public MetricsProperties {
        token = token == null ? "" : token.trim();
    }

    public boolean enabled() {
        return !token.isEmpty();
    }
}
