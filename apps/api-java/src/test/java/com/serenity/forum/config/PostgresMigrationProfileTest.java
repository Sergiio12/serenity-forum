package com.serenity.forum.config;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Properties;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.io.ClassPathResource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/** Keeps the optional PostgreSQL Flyway history aligned with the default H2 history. */
class PostgresMigrationProfileTest {

    private static final Pattern VERSION = Pattern.compile("V\\d+__.*\\.sql");

    private static final Path H2_MIGRATIONS = resourcePath("db/migration");
    private static final Path POSTGRES_MIGRATIONS = resourcePath("db/migration-postgres");

    @Test
    void mirrorsEveryDefaultMigrationInTheSameOrder() throws IOException {
        List<String> h2 = versions(H2_MIGRATIONS);
        List<String> postgres = versions(POSTGRES_MIGRATIONS);

        assertThat(postgres).containsExactlyElementsOf(h2);
    }

    @Test
    void loadsPostgresProfileWithoutChangingH2Defaults() {
        Properties h2 = yamlProperties("application.yml");
        Properties postgres = yamlProperties("application-postgres.yml");

        assertThat(h2).containsEntry("spring.datasource.url",
                "jdbc:h2:file:./data/serenity;MODE=LEGACY;AUTO_SERVER=FALSE");
        assertThat(h2).containsEntry("spring.datasource.driver-class-name", "org.h2.Driver");
        assertThat(h2).containsEntry("spring.flyway.locations", "classpath:db/migration");
        assertThat(h2).containsEntry("spring.jpa.hibernate.ddl-auto", "validate");

        assertThat(postgres).containsEntry("spring.config.activate.on-profile", "postgres");
        assertThat(postgres.getProperty("spring.datasource.url")).startsWith("${SERENITY_DB_URL:");
        assertThat(postgres.getProperty("spring.datasource.username")).startsWith("${SERENITY_DB_USERNAME:");
        assertThat(postgres.getProperty("spring.datasource.password")).startsWith("${SERENITY_DB_PASSWORD:");
        assertThat(postgres).containsEntry("spring.datasource.driver-class-name", "org.postgresql.Driver");
        assertThat(postgres).containsEntry("spring.jpa.hibernate.ddl-auto", "validate");
        assertThat(postgres).containsEntry("spring.flyway.locations", "classpath:db/migration-postgres");
    }

    @Test
    void removesKnownH2OnlySyntaxFromThePostgresCopies() throws IOException {
        try (var files = Files.list(POSTGRES_MIGRATIONS)) {
            files.filter(path -> VERSION.matcher(path.getFileName().toString()).matches())
                    .forEach(path -> assertThatCode(() -> assertPostgresSyntax(path)).doesNotThrowAnyException());
        }
    }

    private static List<String> versions(Path folder) throws IOException {
        try (var files = Files.list(folder)) {
            return files.filter(path -> VERSION.matcher(path.getFileName().toString()).matches())
                    .map(path -> path.getFileName().toString())
                    .sorted(Comparator.comparingInt(PostgresMigrationProfileTest::version))
                    .toList();
        }
    }

    private static int version(String filename) {
        return Integer.parseInt(filename.substring(1, filename.indexOf("__")));
    }

    private static Properties yamlProperties(String resource) {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource(resource));
        return Objects.requireNonNull(yaml.getObject());
    }

    private static Path resourcePath(String resource) {
        try {
            return Path.of(Objects.requireNonNull(
                    PostgresMigrationProfileTest.class.getClassLoader().getResource(resource)).toURI());
        } catch (Exception exception) {
            throw new IllegalStateException("Missing classpath resource: " + resource, exception);
        }
    }

    private static void assertPostgresSyntax(Path path) throws IOException {
        String sql = Files.readString(path);
        assertThat(sql).doesNotContain("RANDOM_UUID()", "DATEADD(", "TINYINT", "ENUM(", "AUTO_INCREMENT",
                "ALTER COLUMN post_id SET NULL");
    }
}
