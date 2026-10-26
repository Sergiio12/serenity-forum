package com.serenity.forum.security;

import com.serenity.forum.config.AppProperties;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The brute-force wall: after the configured number of attempts the same
 * client and account are rejected, while other clients and accounts keep
 * their own independent window.
 */
class LoginRateGuardTest {

    private LoginRateGuard guard(int loginAttempts, int registerPerHour) {
        AppProperties properties = new AppProperties(
                new AppProperties.Jwt("clave-de-prueba-larga-suficiente-32", 60, 30),
                new AppProperties.Cors(List.of()), true,
                new AppProperties.Security(loginAttempts, 15, registerPerHour, 3, 0, 0),
                new AppProperties.Moderation(3),
                new AppProperties.Posting(10, 60, 30, 120, 10, 120));
        return new LoginRateGuard(new RateLimiter(), properties);
    }

    @Test
    void allowsUpToTheLimitAndThenLocks() {
        LoginRateGuard guard = guard(3, 5);
        assertThatCode(() -> {
            guard.checkLogin("10.0.0.1", "nube_tinta");
            guard.checkLogin("10.0.0.1", "nube_tinta");
            guard.checkLogin("10.0.0.1", "nube_tinta");
        }).doesNotThrowAnyException();

        assertThatThrownBy(() -> guard.checkLogin("10.0.0.1", "nube_tinta"))
                .isInstanceOf(LoginRateGuard.TooManyAttemptsException.class);
    }

    @Test
    void theLockIsPerClientAndPerAccount() {
        LoginRateGuard guard = guard(2, 5);
        guard.checkLogin("10.0.0.1", "ana");
        guard.checkLogin("10.0.0.1", "ana");
        assertThatThrownBy(() -> guard.checkLogin("10.0.0.1", "ana"))
                .isInstanceOf(LoginRateGuard.TooManyAttemptsException.class);

        // A different account or a different address keep their own window.
        assertThatCode(() -> guard.checkLogin("10.0.0.1", "carlos")).doesNotThrowAnyException();
        assertThatCode(() -> guard.checkLogin("10.0.0.2", "ana")).doesNotThrowAnyException();
    }

    @Test
    void registrationsAreThrottledPerAddress() {
        LoginRateGuard guard = guard(5, 2);
        assertThatCode(() -> {
            guard.checkRegister("10.0.0.9");
            guard.checkRegister("10.0.0.9");
        }).doesNotThrowAnyException();
        assertThatThrownBy(() -> guard.checkRegister("10.0.0.9"))
                .isInstanceOf(LoginRateGuard.TooManyAttemptsException.class);
        assertThatCode(() -> guard.checkRegister("10.0.1.9")).doesNotThrowAnyException();
    }


    @Test
    void usernameProbesAreThrottledPerAddressToo() {
        LoginRateGuard guard = guard(5, 5);
        assertThatCode(() -> {
            guard.checkUsernameProbe("10.0.0.7");
            guard.checkUsernameProbe("10.0.0.7");
            guard.checkUsernameProbe("10.0.0.7");
        }).doesNotThrowAnyException();
        assertThatThrownBy(() -> guard.checkUsernameProbe("10.0.0.7"))
                .isInstanceOf(LoginRateGuard.TooManyAttemptsException.class);
        assertThatCode(() -> guard.checkUsernameProbe("10.0.0.8")).doesNotThrowAnyException();
    }
}
