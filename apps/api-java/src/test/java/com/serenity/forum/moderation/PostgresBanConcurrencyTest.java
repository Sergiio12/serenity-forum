package com.serenity.forum.moderation;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

/** Runs the same lock-order and stale-view cases on the production database engine. */
@ActiveProfiles("postgres")
@TestPropertySource(properties = {
    "spring.datasource.url=${SERENITY_DB_URL}",
    "spring.datasource.username=${SERENITY_DB_USERNAME:serenity}",
    "spring.datasource.password=${SERENITY_DB_PASSWORD:}",
    "spring.datasource.driver-class-name=org.postgresql.Driver",
    "spring.flyway.locations=classpath:db/migration-postgres",
    "serenity.seed-demo-data=true"
})
@EnabledIfEnvironmentVariable(named = "SERENITY_RUN_POSTGRES_TESTS", matches = "true")
class PostgresBanConcurrencyTest extends BanConcurrencyTest {
}
