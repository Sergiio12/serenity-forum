package com.serenity.forum.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * S-66: no deployment profile may sign sessions with the key published in the
 * repository, whether it arrives by inheritance ({@code postgres} without
 * {@code prod}) or because an operator pasted it into the variable.
 */
class SigningKeyGuardTest {

    private static final String OWN_SECRET = "a-secret-the-operator-generated-with-openssl-rand-base64-48-x";

    @Test
    @DisplayName("the constant matches the default application.yml actually ships")
    void knowsTheRealDevelopmentDefault() {
        // Bound from the real file: if somebody rotates the literal in the YAML
        // and forgets the guard, this is the case that notices.
        new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withUserConfiguration(AppPropertiesOnly.class)
                .run(context -> assertThat(context.getBean(AppProperties.class).jwt().secret())
                        .isEqualTo(SigningKeyGuard.DEVELOPMENT_SECRET));
    }

    @Test
    @DisplayName("postgres without prod refuses to start with the development key")
    void postgresAloneRefusesTheDevelopmentKey() {
        assertThatThrownBy(() -> SigningKeyGuard.check(SigningKeyGuard.DEVELOPMENT_SECRET, "postgres"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("postgres")
                .hasMessageContaining("SERENITY_JWT_SECRET");
    }

    @Test
    @DisplayName("prod refuses the development key even when the variable is set to it")
    void prodRefusesThePastedDevelopmentKey() {
        assertThatThrownBy(() -> SigningKeyGuard.check(SigningKeyGuard.DEVELOPMENT_SECRET, "prod", "postgres"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("prod");
    }

    @Test
    @DisplayName("a deployment with its own key and a developer with the default both start")
    void ownKeyAndDevelopmentMachineStart() {
        assertThatCode(() -> SigningKeyGuard.check(OWN_SECRET, "prod", "postgres")).doesNotThrowAnyException();
        assertThatCode(() -> SigningKeyGuard.check(SigningKeyGuard.DEVELOPMENT_SECRET)).doesNotThrowAnyException();
        assertThatCode(() -> SigningKeyGuard.check(SigningKeyGuard.DEVELOPMENT_SECRET, "test"))
                .doesNotThrowAnyException();
    }

    @Configuration
    @EnableConfigurationProperties(AppProperties.class)
    static class AppPropertiesOnly {
    }
}
