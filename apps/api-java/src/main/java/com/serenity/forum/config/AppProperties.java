package com.serenity.forum.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/**
 * Application specific configuration, bound from the {@code serenity.*} properties.
 */
@ConfigurationProperties(prefix = "serenity")
public record AppProperties(Jwt jwt, Cors cors, boolean seedDemoData, Security security,
        Moderation moderation, Posting posting) {

    /**
     * JWT signing settings: the normal session and the "remember me" session.
     */
    public record Jwt(String secret, long expirationMinutes, long rememberExpirationDays) {
    }

    /**
     * Cross-origin settings for the Angular dev server.
     */
    public record Cors(List<String> allowedOrigins) {
    }

    /**
     * Brute-force guard thresholds of the authentication endpoints, plus how
     * many reverse proxies the deployment trusts in front of the application:
     * with none, the forwarded headers are ignored and every address is the TCP
     * peer, so no client can choose the address its limits are counted by.
     */
    public record Security(int loginAttempts, int loginWindowMinutes, int registerPerHour,
            int usernameChecksPerHour, int trustedProxyHops) {
    }

    /**
     * Community safety tuning: how many first messages of a fresh account
     * wait in the staff quarantine before the account is trusted (0 disables).
     */
    public record Moderation(int quarantineFirstPosts) {
    }

    /**
     * Anti-flood ceilings of the member content channels, per account and hour.
     */
    public record Posting(int threadsPerHour, int postsPerHour, int wallActionsPerHour,
            int messagesPerHour, int reportsPerHour) {
    }
}
