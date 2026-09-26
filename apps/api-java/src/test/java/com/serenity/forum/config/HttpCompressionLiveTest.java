package com.serenity.forum.config;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.zip.GZIPInputStream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Compression observed over a real socket.
 *
 * <p>{@code HttpCompressionTest} asserts what the configuration resolves to; this
 * asserts what a client actually receives. Both are needed, and neither replaces
 * the other: the resolved values say nothing about whether the container honours
 * them, and a passing round trip says nothing about which types are covered.
 *
 * <p>It runs on a random port with its own in-memory database, so it boots a
 * second application context. That is deliberate. MockMvc —what the rest of the
 * suite uses— dispatches straight into the {@code DispatcherServlet} and never
 * touches Tomcat, which is where compression happens: a MockMvc test of this
 * feature would pass with compression switched off.
 *
 * <p>The client is the JDK's own, not {@code TestRestTemplate}, because it has to
 * leave the body alone. A template that transparently inflated the response would
 * hide the very header under test.
 *
 * <p>{@code spring.main.register-shutdown-hook=false} is not decoration. A
 * context with a real server registers a JVM shutdown hook; under the standalone
 * JUnit console the JVM starts exiting the moment the run ends, the hook then
 * tries to close the context on a class loader that is already being torn down,
 * and Logback fails to load its own {@code ThrowableProxy} — a stack trace in
 * every run, after the green summary. The test framework closes the context
 * itself, so the hook has nothing to do here.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "spring.datasource.url=jdbc:h2:mem:serenity-compression;DB_CLOSE_DELAY=-1",
            "spring.main.register-shutdown-hook=false"
        })
@ActiveProfiles("test")
class HttpCompressionLiveTest {

    /** A public, seeded listing: comfortably above the one-kilobyte threshold. */
    private static final String PUBLIC_LISTING = "/api/categories";

    @LocalServerPort
    private int port;

    private final HttpClient client = HttpClient.newHttpClient();

    @Test
    @DisplayName("a client that accepts gzip receives a smaller body and can read it")
    void compressesWhatTheClientAccepts() throws Exception {
        HttpResponse<byte[]> response = get(PUBLIC_LISTING, true);

        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.headers().firstValue("Content-Encoding"))
                .as("the container should have compressed it")
                .contains("gzip");

        // Decompressing here is the point: a body that is merely shorter proves
        // nothing if it cannot be read back. This also catches the classic failure
        // of compressing twice, which yields a stream no client can open.
        String json = inflate(response.body());
        assertThat(json).startsWith("[");
        assertThat(json).contains("slug");
    }

    @Test
    @DisplayName("a client that does not accept gzip is left alone")
    void leavesAloneWhatTheClientDidNotAskFor() throws Exception {
        HttpResponse<byte[]> plain = get(PUBLIC_LISTING, false);
        HttpResponse<byte[]> compressed = get(PUBLIC_LISTING, true);

        assertThat(plain.headers().firstValue("Content-Encoding")).isEmpty();
        String plainBody = new String(plain.body(), StandardCharsets.UTF_8);
        assertThat(plainBody).isEqualTo(inflate(compressed.body()));

        // Measured, not assumed: this is the whole reason the setting exists. If a
        // future change made the payloads trivial this assertion would start
        // failing and someone would have to look at whether it still earns its
        // place, which is the honest outcome.
        assertThat(compressed.body().length)
                .as("compressed body against %d bytes in clear", plain.body().length)
                .isLessThan(plain.body().length);
    }

    /** Issues one request, asking for gzip only when told to. */
    private HttpResponse<byte[]> get(String path, boolean acceptsGzip) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path));
        if (acceptsGzip) {
            request.header("Accept-Encoding", "gzip");
        }
        return client.send(request.GET().build(), HttpResponse.BodyHandlers.ofByteArray());
    }

    /** Inflates a gzip body as UTF-8 text. */
    private static String inflate(byte[] body) throws Exception {
        try (GZIPInputStream gzip = new GZIPInputStream(new ByteArrayInputStream(body))) {
            return new String(gzip.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
