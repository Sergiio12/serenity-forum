package com.serenity.forum.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What the {@code postgres} profile guarantees on its own (S-68), bound from
 * the real {@code application-postgres.yml} like {@link ProductionProfileTest}
 * does for {@code prod}: a real database must not receive the demonstration
 * forum —six accounts with a password written in this repository— unless the
 * operator asks for it, and {@code prod} must win whatever the order of the
 * profiles.
 */
class PostgresProfileTest {

    private ApplicationContextRunner runner(String profiles) {
        return new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withPropertyValues("spring.profiles.active=" + profiles)
                .withUserConfiguration(AppPropertiesOnly.class);
    }

    @Test
    @DisplayName("postgres alone does not seed the demo forum")
    void postgresAloneDoesNotSeed() {
        runner("postgres").run(context -> assertThat(context.getBean(AppProperties.class).seedDemoData()).isFalse());
    }

    @Test
    @DisplayName("a developer may ask for the demo forum on PostgreSQL explicitly")
    void postgresSeedsOnlyWhenAsked() {
        runner("postgres").withPropertyValues("SERENITY_SEED_DEMO_DATA=true")
                .run(context -> assertThat(context.getBean(AppProperties.class).seedDemoData()).isTrue());
    }

    @Test
    @DisplayName("the development default still seeds, so make api-run keeps its demo forum")
    void developmentStillSeeds() {
        new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withUserConfiguration(AppPropertiesOnly.class)
                .run(context -> assertThat(context.getBean(AppProperties.class).seedDemoData()).isTrue());
    }

    @Test
    @DisplayName("prod never seeds, even asked for and whatever the profile order")
    void prodNeverSeeds() {
        // «prod,postgres» lets the postgres file resolve the variable last: the
        // property alone would say true. The policy is what keeps prod clean.
        runner("prod,postgres").withPropertyValues("SERENITY_SEED_DEMO_DATA=true",
                "SERENITY_JWT_SECRET=a-secret-the-operator-generated-with-openssl-rand-base64-48-x",
                "SERENITY_PUBLIC_BASE_URL=https://foro.example.org")
                .run(context -> {
                    AppProperties properties = context.getBean(AppProperties.class);
                    assertThat(new DemoSeedPolicy(properties, context.getEnvironment()).allows()).isFalse();
                });
        assertThat(new DemoSeedPolicy(true, true, false).allows()).isFalse();
        assertThat(new DemoSeedPolicy(true, false, true).allows()).isTrue();
        assertThat(new DemoSeedPolicy(false, false, false).allows()).isFalse();
    }

    @Configuration
    @EnableConfigurationProperties(AppProperties.class)
    static class AppPropertiesOnly {
    }
}
