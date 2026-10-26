package com.serenity.forum.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.config.AppProperties;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The in-house HS256 codec: a valid token round-trips, and every tampering
 * route (payload edit, wrong key, expiry, garbage) fails verification.
 */
class JwtServiceTest {

    private static final String SECRET = "clave-de-prueba-con-mas-de-treinta-y-dos-bytes-para-hmac";

    private final ObjectMapper mapper = new ObjectMapper();

    private JwtService service(String secret, long expirationMinutes) {
        return new JwtService(new AppProperties(new AppProperties.Jwt(secret, expirationMinutes, 30),
                new AppProperties.Cors(List.of("http://localhost:4200")), true,
                new AppProperties.Security(8, 15, 10, 60, 0, 0), new AppProperties.Moderation(3),
                new AppProperties.Posting(10, 60, 30, 120, 10, 120)), mapper);
    }

    @Test
    void issuesAndReadsAValidToken() {
        JwtService service = service(SECRET, 60);
        String token = service.generateToken("nube_tinta", "MEMBER", 3);
        assertThat(token.split("\\.")).hasSize(3);
        assertThat(service.parseUsername(token)).contains("nube_tinta");
        JwtService.SessionClaims claims = service.parseClaims(token).orElseThrow();
        assertThat(claims.username()).isEqualTo("nube_tinta");
        assertThat(claims.tokenVersion()).isEqualTo(3);
        assertThat(claims.remembered()).isFalse();
        assertThat(claims.issuedAt()).isAfter(java.time.Instant.now().minusSeconds(60));
    }

    @Test
    void rememberMeExtendsTheLifetimeWellBeyondTheNormalSession() {
        JwtService service = service(SECRET, 60);
        long normal = exp(service.generateToken("nube_tinta", "MEMBER", 0, false));
        long remembered = exp(service.generateToken("nube_tinta", "MEMBER", 0, true));
        assertThat(remembered - normal).isGreaterThan(60L * 60 * 24 * 27);
    }

    /** Reads the raw exp claim straight from the payload. */
    private long exp(String token) {
        try {
            String payload = new String(Base64.getUrlDecoder().decode(token.split("\\.")[1]),
                    StandardCharsets.UTF_8);
            return new ObjectMapper().readTree(payload).path("exp").asLong();
        } catch (Exception malformed) {
            return 0;
        }
    }

    @Test
    void rejectsATamperedPayload() {
        JwtService service = service(SECRET, 60);
        String token = service.generateToken("nube_tinta", "MEMBER", 0);
        String[] parts = token.split("\\.");
        String forgedPayload = Base64.getUrlEncoder().withoutPadding()
                .encodeToString("{\"sub\":\"admin\",\"role\":\"ADMIN\",\"iat\":1,\"exp\":9999999999L}"
                        .getBytes(StandardCharsets.UTF_8));
        String forged = parts[0] + "." + forgedPayload + "." + parts[2];
        assertThat(service.parseUsername(forged)).isEmpty();
    }

    @Test
    void rejectsATokenSignedWithAnotherKey() {
        String token = service(SECRET, 60).generateToken("nube_tinta", "MEMBER", 0);
        assertThat(service(SECRET, 60).parseUsername(token)).contains("nube_tinta");
        assertThat(service("otra-clave-totalmente-distinta-y-larga-para-test", 60).parseUsername(token)).isEmpty();
    }

    @Test
    void rejectsAnExpiredToken() {
        JwtService service = service(SECRET, -10);
        String token = service.generateToken("nube_tinta", "MEMBER", 0);
        assertThat(service.parseUsername(token)).isEmpty();
    }

    @Test
    void rejectsGarbage() {
        JwtService service = service(SECRET, 60);
        assertThat(service.parseUsername("no-es-un-token")).isEmpty();
        assertThat(service.parseUsername("a.b.c")).isEmpty();
        assertThat(service.parseUsername("")).isEmpty();
    }

    @Test
    void refusesAWeakSigningSecret() {
        assertThatThrownBy(() -> service("corta", 60))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("32 bytes");
    }
}
