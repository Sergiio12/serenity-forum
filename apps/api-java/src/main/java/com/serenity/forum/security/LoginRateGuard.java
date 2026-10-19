package com.serenity.forum.security;

import com.serenity.forum.common.RateLimitedException;
import com.serenity.forum.config.AppProperties;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Locale;

/**
 * Brute-force guard of the authentication endpoints: a small number of
 * attempts per window, counted per client IP and per targeted account, so
 * spraying credentials or hammering one account both hit the same wall.
 */
@Component
public class LoginRateGuard {

    /** Domain exception the REST handler translates into HTTP 429 with its {@code Retry-After}. */
    public static class TooManyAttemptsException extends RateLimitedException {

        public TooManyAttemptsException(String message, Duration retryAfter) {
            super(message, retryAfter);
        }
    }

    private static final Duration REGISTER_WINDOW = Duration.ofHours(1);

    private final RateLimiter limiter;
    private final AppProperties.Security limits;

    public LoginRateGuard(RateLimiter limiter, AppProperties properties) {
        this.limiter = limiter;
        this.limits = properties.security();
    }

    /**
     * Throws 429 when this client has exhausted the login attempts of the window.
     */
    public void checkLogin(String clientIp, String identifier) {
        String target = identifier == null ? "" : identifier.trim().toLowerCase(Locale.ROOT);
        String key = "login|" + clientIp + '|' + target;
        if (!limiter.tryAcquire(key, limits.loginAttempts(), Duration.ofMinutes(limits.loginWindowMinutes()))) {
            throw new TooManyAttemptsException(
                    "Demasiados intentos de acceso. Espera unos minutos antes de volver a probar.",
                    limiter.retryAfter(key));
        }
    }

    /**
     * Throws 429 when this client has exhausted the registrations of the hour.
     */
    public void checkRegister(String clientIp) {
        String key = "register|" + clientIp;
        if (!limiter.tryAcquire(key, limits.registerPerHour(), REGISTER_WINDOW)) {
            throw new TooManyAttemptsException(
                    "Se han registrado demasiadas cuentas desde esta conexión. Inténtalo más tarde.",
                    limiter.retryAfter(key));
        }
    }

    /**
     * Throws 429 past the hourly password-reset requests of an address: the
     * endpoint answers the same for every identifier, so the only thing a
     * sweep could achieve is mailing members, and this keeps that to a trickle.
     * Shares the sign-up budget: both are "create or recover an account".
     */
    public void checkPasswordReset(String clientIp) {
        String key = "password-reset|" + clientIp;
        if (!limiter.tryAcquire(key, limits.registerPerHour(), REGISTER_WINDOW)) {
            throw new TooManyAttemptsException(
                    "Demasiadas solicitudes de restablecimiento desde esta dirección. Inténtalo más tarde.",
                    limiter.retryAfter(key));
        }
    }

    /**
     * Throws 429 past the hourly username probes: the availability check is
     * an open endpoint, so without a wall it doubles as an enumeration
     * oracle of registered names. The limit is sized for forms —debounced
     * keystrokes of a human registering—, not for dictionary sweeps.
     */
    public void checkUsernameProbe(String clientIp) {
        String key = "username-ajax|" + clientIp;
        if (!limiter.tryAcquire(key, limits.usernameChecksPerHour(), REGISTER_WINDOW)) {
            throw new TooManyAttemptsException(
                    "Demasiadas consultas de disponibilidad de nombre. Inténtalo más tarde.",
                    limiter.retryAfter(key));
        }
    }
}
