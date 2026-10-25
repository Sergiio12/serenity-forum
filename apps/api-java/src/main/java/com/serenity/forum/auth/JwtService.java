package com.serenity.forum.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.serenity.forum.config.AppProperties;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * Issues and validates the JWT tokens used for stateless authentication.
 *
 * <p>The codec is written in-house (HS256, the RFC 7515 subset the forum
 * needs) instead of pulling a third-party JWT library: the JOSE header is a
 * fixed constant, the payload carries only {@code sub}, {@code role},
 * {@code iat} and {@code exp}, and signatures are compared in constant time
 * to avoid timing oracles. Tokens from a foreign issuer can never validate
 * because the algorithm is never read from the token itself.</p>
 */
@Service
public class JwtService {

    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER = Base64.getUrlDecoder();
    private static final String HS256_HEADER = encode("{\"alg\":\"HS256\",\"typ\":\"JWT\"}");
    private static final Duration CLOCK_SKEW = Duration.ofSeconds(30);
    private static final int MIN_SECRET_BYTES = 32;

    private final byte[] secret;
    private final Duration expiration;
    private final Duration rememberExpiration;
    private final ObjectMapper mapper;

    public JwtService(AppProperties properties, ObjectMapper mapper) {
        String provided = properties.jwt().secret();
        if (provided == null || provided.getBytes(StandardCharsets.UTF_8).length < MIN_SECRET_BYTES) {
            throw new IllegalStateException(
                    "La clave de firma JWT debe tener al menos " + MIN_SECRET_BYTES + " bytes (serenity.jwt.secret).");
        }
        this.secret = provided.getBytes(StandardCharsets.UTF_8);
        this.expiration = Duration.ofMinutes(properties.jwt().expirationMinutes());
        this.rememberExpiration = Duration.ofDays(properties.jwt().rememberExpirationDays());
        this.mapper = mapper;
    }

    /**
     * Builds a signed token for the given username with the normal lifetime.
     */
    public String generateToken(String username, String role, int tokenVersion) {
        return generateToken(username, role, tokenVersion, false);
    }

    /**
     * Builds a signed token; {@code remember} extends the session to ~30 days.
     */
    public String generateToken(String username, String role, int tokenVersion, boolean remember) {
        return generateToken(username, role, tokenVersion, remember, Instant.now());
    }

    /**
     * Same, issued at an explicit instant. Package-private: the step-up tests
     * need a token older than the re-authentication window without waiting.
     */
    String generateToken(String username, String role, int tokenVersion, boolean remember, Instant now) {
        ObjectNode claims = mapper.createObjectNode();
        claims.put("sub", username);
        claims.put("role", role);
        claims.put("ver", tokenVersion);
        claims.put("iat", now.getEpochSecond());
        claims.put("exp", now.plus(remember ? rememberExpiration : expiration).getEpochSecond());
        String payload = encode(claims.toString());
        String signingInput = HS256_HEADER + "." + payload;
        return signingInput + "." + ENCODER.encodeToString(sign(signingInput));
    }

    /**
     * The verified subject and token version of a session, or empty.
     */
    public Optional<SessionClaims> parseClaims(String token) {
        return parseUsername(token).flatMap(subject -> {
            try {
                String[] parts = token.split("\\.");
                JsonNode claims = mapper.readTree(DECODER.decode(parts[1]));
                long issued = claims.path("iat").asLong(0);
                long expires = claims.path("exp").asLong(0);
                return Optional.of(new SessionClaims(subject, claims.path("ver").asInt(0),
                        Instant.ofEpochSecond(issued), expires - issued > expiration.toSeconds()));
            } catch (Exception malformed) {
                return Optional.empty();
            }
        });
    }

    /**
     * Verified contents of a valid session token. {@code issuedAt} is the
     * moment the credentials were last proven (every token is born from a
     * sign-in, a verified second step or a re-authentication; none is
     * refreshed silently), which is what the step-up gate measures;
     * {@code remembered} tells a ~30-day session from a normal one so a
     * re-issued token keeps the lifetime the person chose.
     */
    public record SessionClaims(String username, int tokenVersion, Instant issuedAt, boolean remembered) {
    }

    /**
     * Extracts the username from a token. Returns empty when the signature,
     * the structure or the expiration window fail verification.
     */
    public Optional<String> parseUsername(String token) {
        String[] parts = token == null ? new String[0] : token.split("\\.");
        if (parts.length != 3) {
            return Optional.empty();
        }
        byte[] expected = sign(parts[0] + "." + parts[1]);
        byte[] provided;
        try {
            provided = DECODER.decode(parts[2]);
        } catch (IllegalArgumentException malformed) {
            return Optional.empty();
        }
        if (!MessageDigest.isEqual(expected, provided)) {
            return Optional.empty();
        }
        try {
            JsonNode claims = mapper.readTree(DECODER.decode(parts[1]));
            long exp = claims.path("exp").asLong(0);
            if (Instant.now().getEpochSecond() - CLOCK_SKEW.toSeconds() >= exp) {
                return Optional.empty();
            }
            String subject = claims.path("sub").asText(null);
            return subject == null || subject.isBlank() ? Optional.empty() : Optional.of(subject);
        } catch (Exception malformed) {
            return Optional.empty();
        }
    }

    private byte[] sign(String input) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
        } catch (Exception cryptoFailure) {
            throw new IllegalStateException("No se pudo firmar el token de sesión.", cryptoFailure);
        }
    }

    private static String encode(String raw) {
        return ENCODER.encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }
}
