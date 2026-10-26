package com.serenity.forum.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

import java.util.List;

/**
 * Application specific configuration, bound from the {@code serenity.*} properties.
 */
@ConfigurationProperties(prefix = "serenity")
public record AppProperties(Jwt jwt, Cors cors, boolean seedDemoData, Security security,
        Moderation moderation, Posting posting, Push push) {

    /** Selects the full configuration constructor when the compatibility overload exists. */
    @ConstructorBinding
    public AppProperties {
    }

    /**
     * Compatibility constructor for small unit tests that only need rate-limit
     * or JWT settings. Push is opt-in and therefore disabled in this form.
     */
    public AppProperties(Jwt jwt, Cors cors, boolean seedDemoData, Security security,
            Moderation moderation, Posting posting) {
        this(jwt, cors, seedDemoData, security, moderation, posting, Push.disabled());
    }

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
     *
     * <p>{@code passwordCost} is the BCrypt work factor of new hashes
     * (log2 rounds). {@code 0} means the default, {@link #DEFAULT_PASSWORD_COST};
     * the test profile lowers it so the suite does not spend its time hashing.
     * Existing hashes with a lower cost are re-hashed the next time their
     * owner signs in, so raising it needs no migration.</p>
     */
    public record Security(int loginAttempts, int loginWindowMinutes, int registerPerHour,
            int usernameChecksPerHour, int trustedProxyHops, int passwordCost) {

        /** Cost of a fresh BCrypt hash: ~250 ms per verification on current hardware. */
        public static final int DEFAULT_PASSWORD_COST = 12;

        private static final int MIN_COST = 4;
        private static final int MAX_COST = 31;

        /** The effective cost: the default when unset, refused outside BCrypt's range. */
        public int effectivePasswordCost() {
            int cost = passwordCost == 0 ? DEFAULT_PASSWORD_COST : passwordCost;
            if (cost < MIN_COST || cost > MAX_COST) {
                throw new IllegalStateException("serenity.security.password-cost debe estar entre " + MIN_COST
                        + " y " + MAX_COST + " (log2 de rondas BCrypt); vale " + passwordCost + ".");
            }
            return cost;
        }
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
            int messagesPerHour, int reportsPerHour, int socialActionsPerHour) {
    }

    /**
     * VAPID/Web Push delivery settings. Blank keys deliberately disable delivery
     * even when the feature flag is copied into a development profile.
     */
    public record Push(boolean enabled, String publicKey, String privateKey, String subject, int ttlSeconds) {

        /** Safe default for tests and installations without a push provider. */
        public static Push disabled() {
            return new Push(false, "", "", "mailto:admin@example.invalid", 60);
        }
    }
}
