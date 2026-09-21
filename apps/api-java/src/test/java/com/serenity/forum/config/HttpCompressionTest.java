package com.serenity.forum.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.web.ServerProperties;
import org.springframework.boot.web.server.Compression;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What the shipped {@code application.yml} resolves to for HTTP compression.
 *
 * <p>Compression is the kind of setting that fails silently. Switch it off, or
 * let the type list drift back to the framework default, and every test still
 * passes while the forum goes back to sending five kilobytes where it could send
 * one and a half. Nothing in an integration suite observes it, because MockMvc
 * never reaches the container that does the compressing — so the resolved values
 * are asserted here instead.
 *
 * <p>Bound with {@link ApplicationContextRunner} rather than by booting the
 * application, following {@code ProductionProfileTest}: the contract under test
 * is which values the file resolves to, not that a context starts behind them.
 * The case that proves the container really compresses needs a socket and lives
 * in {@code HttpCompressionLiveTest}.
 */
class HttpCompressionTest {

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withInitializer(new ConfigDataApplicationContextInitializer())
            .withUserConfiguration(ServerPropertiesOnly.class);

    @Test
    @DisplayName("the API compresses its responses")
    void compressionIsOn() {
        runner.run(context -> assertThat(compression(context).getEnabled())
                .as("Spring Boot ships with compression off, so this needs saying out loud")
                .isTrue());
    }

    @Test
    @DisplayName("error responses are compressed too, which the default type list would miss")
    void coversProblemResponses() {
        // The framework default lists application/json but not
        // application/problem+json, and that is exactly what RestExceptionHandler
        // returns. Inheriting the default would leave the validation failures —
        // with their list of offending fields, some of the longest bodies there
        // are — as the only uncompressed responses of the API.
        runner.run(context -> assertThat(compression(context).getMimeTypes())
                .contains("application/json", "application/problem+json"));
    }

    @Test
    @DisplayName("the feed and the audit export are covered as well")
    void coversTheOtherTextualTypes() {
        runner.run(context -> assertThat(compression(context).getMimeTypes())
                .contains("application/rss+xml", "application/x-ndjson"));
    }

    @Test
    @DisplayName("the live notification stream stays out of the list")
    void leavesTheEventStreamAlone() {
        // Compressing an open stream makes the container hold bytes back until a
        // buffer fills, so notifications would arrive late to save nothing: the
        // frames are tiny. The exclusion is a decision, and this is where it stops
        // being one that a well-meant "add the missing type" can undo unnoticed.
        runner.run(context -> assertThat(compression(context).getMimeTypes())
                .doesNotContain("text/event-stream"));
    }

    @Test
    @DisplayName("bodies below a kilobyte travel as they are")
    void skipsBodiesTooSmallToPayOff() {
        // Gzip carries a header and an initial dictionary; below roughly a
        // kilobyte that overhead can exceed the saving, and a compressed 200-byte
        // answer is simply slower to produce for nothing.
        runner.run(context -> assertThat(compression(context).getMinResponseSize().toBytes())
                .isEqualTo(1024L));
    }

    private static Compression compression(org.springframework.context.ApplicationContext context) {
        return context.getBean(ServerProperties.class).getCompression();
    }

    /** Binds only {@link ServerProperties}: no server, no database, no filters. */
    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(ServerProperties.class)
    static class ServerPropertiesOnly {
    }
}
