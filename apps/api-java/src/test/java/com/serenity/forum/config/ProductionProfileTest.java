package com.serenity.forum.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.auth.JwtService;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * What the {@code prod} profile guarantees, checked against the real
 * {@code application-prod.yml} instead of a copy of its values.
 *
 * <p>The profile exists to remove the defaults that are safe to develop with and
 * not safe to deploy. None of that is visible in a passing integration suite,
 * because every test runs under {@code test}: a profile that silently kept the
 * literal JWT secret or the demo seeding would break nothing here and everything
 * in production. These cases bind the properties the same way the application
 * does and assert on the outcome.
 *
 * <p>Binding is exercised with {@link ApplicationContextRunner} rather than by
 * booting the application, so the cases stay fast and no database is involved:
 * the contract under test is which values the profile resolves to, not that the
 * context behind them starts. Where the guarantee is enforced by code rather than
 * by the value itself, the case drives that code, because a value that merely
 * binds is not a value the application will accept.
 */
class ProductionProfileTest {

    /** Minimal secret that passes the length check of {@code JwtService}. */
    private static final String SECRET =
            "test-secret-test-secret-test-secret-test-secret-test-secret-test-secret";

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withPropertyValues("spring.profiles.active=prod")
            .withUserConfiguration(AppPropertiesOnly.class);

    @Test
    @DisplayName("prod binds no usable signing key when SERENITY_JWT_SECRET is absent")
    void bindsNoUsableSigningKeyWithoutTheSecret() {
        // Binding alone proves nothing here: an unresolvable placeholder reaches
        // AppProperties as the raw text "${SERENITY_JWT_SECRET}", which binds
        // happily into a String. What rejects it is the length check in the
        // JwtService constructor, so that is what this case drives. Asserting on
        // context failure instead would only fail once someone added a validator
        // to the properties record.
        runner.withPropertyValues("SERENITY_PUBLIC_BASE_URL=https://foro.example.org")
                .run(context -> assertThatThrownBy(
                        () -> new JwtService(properties(context), new ObjectMapper()))
                        .isInstanceOf(IllegalStateException.class)
                        .hasMessageContaining("serenity.jwt.secret"));
    }

    @Test
    @DisplayName("prod signs with the declared secret when it is provided")
    void signsWithTheDeclaredSecret() {
        running().run(context -> assertThatCode(
                () -> new JwtService(properties(context), new ObjectMapper()))
                .doesNotThrowAnyException());
    }

    @Test
    @DisplayName("prod does not seed the forum with demo accounts")
    void doesNotSeedDemoData() {
        running().run(context -> assertThat(properties(context).seedDemoData()).isFalse());
    }

    @Test
    @DisplayName("prod accepts no cross-origin request until an origin is declared")
    void allowsNoOriginByDefault() {
        running().run(context -> assertThat(properties(context).cors().allowedOrigins()).isEmpty());
    }

    @Test
    @DisplayName("prod keeps the signing settings it does not need to change")
    void keepsTheInheritedSessionSettings() {
        running().run(context -> {
            AppProperties.Jwt jwt = properties(context).jwt();
            assertThat(jwt.expirationMinutes()).isEqualTo(1440L);
            assertThat(jwt.rememberExpirationDays()).isEqualTo(30L);
        });
    }

    /** Runner with the two mandatory production variables supplied. */
    private ApplicationContextRunner running() {
        return runner.withPropertyValues(
                "SERENITY_JWT_SECRET=" + SECRET,
                "SERENITY_PUBLIC_BASE_URL=https://foro.example.org");
    }

    private static AppProperties properties(ApplicationContext context) {
        return context.getBean(AppProperties.class);
    }

    /** Binds {@code serenity.*} without starting the rest of the application. */
    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(AppProperties.class)
    static class AppPropertiesOnly {
    }
}
