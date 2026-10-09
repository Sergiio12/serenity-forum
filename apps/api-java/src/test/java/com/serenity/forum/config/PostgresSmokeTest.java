package com.serenity.forum.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

/** Starts the complete application against PostgreSQL when explicitly enabled. */
@SpringBootTest
@ActiveProfiles({"test", "postgres"})
@EnabledIfEnvironmentVariable(named = "SERENITY_RUN_POSTGRES_TESTS", matches = "true")
class PostgresSmokeTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void appliesEveryMigrationAndValidatesTheCurrentSchema() {
        assertThat(jdbc.queryForObject("SELECT current_database()", String.class)).isNotBlank();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM flyway_schema_history", Integer.class))
                .isEqualTo(45);
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM information_schema.tables
                WHERE table_schema = current_schema() AND table_name = 'forum_resources'
                """, Integer.class)).isEqualTo(1);
    }
}
