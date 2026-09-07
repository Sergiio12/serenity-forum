package com.serenity.forum.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/**
 * Application specific configuration, bound from the {@code serenity.*} properties.
 */
@ConfigurationProperties(prefix = "serenity")
public record AppProperties(Jwt jwt, Cors cors, boolean seedDemoData, Security security) {

    /**
     * JWT signing settings.
     */
    public record Jwt(String secret, long expirationMinutes) {
    }

    /**
     * Cross-origin settings for the Angular dev server.
     */
    public record Cors(List<String> allowedOrigins) {
    }

    /**
     * Brute-force guard thresholds of the authentication endpoints.
     */
    public record Security(int loginAttempts, int loginWindowMinutes, int registerPerHour) {
    }
}
