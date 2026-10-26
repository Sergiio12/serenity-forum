package com.serenity.forum.user;

import com.serenity.forum.access.AuditEntryRepository;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;

/**
 * Retention job for the login-address history: entries older than 90 days
 * are erased, so the related-accounts view only sees recent access patterns.
 * The sign-in alerts of the security trail written before v2.187.0 carried
 * the address as well; the same window takes it out of them (S-90).
 */
@Component
public class LoginIpMaintenance {

    /** What the old alert rows say once their address has expired. */
    static final String EXPIRED_DETAIL = "Inicio de sesión desde una dirección no vista antes (dirección caducada)";

    private static final Duration RETENTION = Duration.ofDays(90);

    private final UserLoginIpRepository loginIps;
    private final AuditEntryRepository trail;

    public LoginIpMaintenance(UserLoginIpRepository loginIps, AuditEntryRepository trail) {
        this.loginIps = loginIps;
        this.trail = trail;
    }

    /** Deletes login addresses older than the retention window. Hourly. */
    @Scheduled(fixedDelay = 3_600_000)
    @Transactional
    public void purgeExpired() {
        purgeExpiredAt(Instant.now());
    }

    /** Same as {@link #purgeExpired()} for a given instant; returns how many trail rows forgot their address. */
    @Transactional
    public int purgeExpiredAt(Instant now) {
        Instant cutoff = now.minus(RETENTION);
        loginIps.deleteByUsedAtBefore(cutoff);
        return trail.forgetAddressesBefore(cutoff, EXPIRED_DETAIL);
    }
}
