package com.serenity.forum.mail;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Outbound mail (ADR 0024). The forum sends exactly one kind of message —the
 * weekly digest a member asked for twice— and only in plain text, so the
 * configuration is deliberately small. A blank {@code host} means no sender
 * at all: the option disappears from Settings and nothing else changes.
 */
@ConfigurationProperties(prefix = "serenity.mail")
public record MailProperties(String host, int port, String username, String password, boolean starttls,
        String from, Digest digest) {

    private static final int DEFAULT_PORT = 587;

    public MailProperties {
        host = host == null ? "" : host.trim();
        port = port <= 0 ? DEFAULT_PORT : port;
        username = username == null ? "" : username.trim();
        password = password == null ? "" : password;
        from = from == null || from.isBlank() ? "no-reply@example.invalid" : from.trim();
        digest = digest == null ? Digest.defaults() : digest;
    }

    /** Whether an SMTP relay is configured at all. */
    public boolean configured() {
        return !host.isEmpty();
    }

    /**
     * The scheduled weekly run. It is switched on separately from the relay so an
     * operator can exercise the circuit by hand ({@code POST /api/admin/digest/run})
     * before leaving it alone.
     */
    public record Digest(boolean enabled, String cron, int maxPerRun, int lookbackDays) {

        private static final int DEFAULT_MAX_PER_RUN = 500;
        private static final int DEFAULT_LOOKBACK_DAYS = 7;

        public Digest {
            cron = cron == null || cron.isBlank() ? "0 0 9 * * MON" : cron.trim();
            maxPerRun = maxPerRun <= 0 ? DEFAULT_MAX_PER_RUN : maxPerRun;
            lookbackDays = lookbackDays <= 0 ? DEFAULT_LOOKBACK_DAYS : lookbackDays;
        }

        public static Digest defaults() {
            return new Digest(false, null, 0, 0);
        }
    }
}
