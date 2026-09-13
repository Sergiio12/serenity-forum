package com.serenity.forum.user;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

/**
 * Retention job for the login-address history: entries older than 90 days
 * are erased, so the related-accounts view only sees recent access patterns.
 */
@Component
public class LoginIpMaintenance {

    private static final Duration RETENTION = Duration.ofDays(90);

    private final UserLoginIpRepository loginIps;

    public LoginIpMaintenance(UserLoginIpRepository loginIps) {
        this.loginIps = loginIps;
    }

    /** Deletes login addresses older than the retention window. Hourly. */
    @Scheduled(fixedDelay = 3_600_000)
    @Transactional
    public void purgeExpired() {
        loginIps.deleteByUsedAtBefore(Instant.now().minus(RETENTION));
    }
}
