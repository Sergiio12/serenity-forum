package com.serenity.forum.mail;

import com.serenity.forum.config.AppProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

/**
 * The links inside the mails. A token is {@code purpose|username|expiry}
 * signed with HMAC-SHA256 under a key derived from the JWT secret, so it
 * needs no table, cannot be forged, and expires on its own. The key is derived
 * —not the JWT key itself— so a mail token can never be mistaken for a session.
 */
@Service
public class MailTokenService {

    /** What a link is for; a confirmation token cannot unsubscribe and vice versa. */
    public enum Purpose {
        CONFIRM, UNSUBSCRIBE, VERIFY_EMAIL
    }

    /** A verified token: who it names and what it allows. */
    public record Claim(Purpose purpose, String username) {
    }

    private static final String ALGORITHM = "HmacSHA256";
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER = Base64.getUrlDecoder();

    private final SecretKeySpec key;
    private final Clock clock;

    @Autowired
    public MailTokenService(AppProperties properties) {
        this(properties, Clock.systemUTC());
    }

    MailTokenService(AppProperties properties, Clock clock) {
        this.clock = clock;
        try {
            byte[] derived = MessageDigest.getInstance("SHA-256")
                    .digest(("serenity-mail|" + properties.jwt().secret()).getBytes(StandardCharsets.UTF_8));
            this.key = new SecretKeySpec(derived, ALGORITHM);
        } catch (GeneralSecurityException impossible) {
            throw new IllegalStateException("SHA-256 missing", impossible);
        }
    }

    /** Issues a token for {@code username} valid for {@code ttl}. */
    public String issue(Purpose purpose, String username, Duration ttl) {
        long expiry = clock.instant().plus(ttl).getEpochSecond();
        String payload = ENCODER.encodeToString((purpose.name() + "|" + username + "|" + expiry)
                .getBytes(StandardCharsets.UTF_8));
        return payload + "." + ENCODER.encodeToString(sign(payload));
    }

    /**
     * Verifies a token for the expected purpose. Empty when the signature does
     * not match, the purpose differs, the token is malformed or it has expired.
     */
    public Optional<Claim> verify(String token, Purpose expected) {
        if (token == null || token.length() > 512) {
            return Optional.empty();
        }
        int dot = token.indexOf('.');
        if (dot <= 0 || dot == token.length() - 1) {
            return Optional.empty();
        }
        String payload = token.substring(0, dot);
        byte[] signature;
        try {
            signature = DECODER.decode(token.substring(dot + 1));
        } catch (IllegalArgumentException malformed) {
            return Optional.empty();
        }
        if (!MessageDigest.isEqual(sign(payload), signature)) {
            return Optional.empty();
        }
        String[] parts;
        try {
            parts = new String(DECODER.decode(payload), StandardCharsets.UTF_8).split("\\|", -1);
        } catch (IllegalArgumentException malformed) {
            return Optional.empty();
        }
        if (parts.length != 3 || !expected.name().equals(parts[0]) || parts[1].isEmpty()) {
            return Optional.empty();
        }
        long expiry;
        try {
            expiry = Long.parseLong(parts[2]);
        } catch (NumberFormatException malformed) {
            return Optional.empty();
        }
        if (Instant.ofEpochSecond(expiry).isBefore(clock.instant())) {
            return Optional.empty();
        }
        return Optional.of(new Claim(expected, parts[1]));
    }

    private byte[] sign(String payload) {
        try {
            Mac mac = Mac.getInstance(ALGORITHM);
            mac.init(key);
            return mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException impossible) {
            throw new IllegalStateException(ALGORITHM + " unavailable", impossible);
        }
    }
}
