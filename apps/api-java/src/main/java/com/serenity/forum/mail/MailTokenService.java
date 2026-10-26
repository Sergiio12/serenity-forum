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
 * —optionally {@code |binding}— signed with HMAC-SHA256 under a key derived
 * from the JWT secret, so it needs no table, cannot be forged, and expires on
 * its own. The key is derived —not the JWT key itself— so a mail token can
 * never be mistaken for a session. The binding ties a token to a state of the
 * account (ADR 0036: a digest of the password hash) so it dies with that
 * state: a link that already did its work cannot do it again.
 */
@Service
public class MailTokenService {

    /** What a link is for; a confirmation token cannot unsubscribe and vice versa. */
    public enum Purpose {
        CONFIRM, UNSUBSCRIBE, VERIFY_EMAIL, RESET_PASSWORD, CHANGE_EMAIL
    }

    /** A verified token: who it names, what it allows and, if any, the state it was bound to. */
    public record Claim(Purpose purpose, String username, String binding) {
        public Claim(Purpose purpose, String username) {
            this(purpose, username, null);
        }

        /** Whether the token was issued for exactly this state (constant-time). */
        public boolean boundTo(String expected) {
            return binding != null && expected != null && MessageDigest.isEqual(
                    binding.getBytes(StandardCharsets.UTF_8), expected.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static final String ALGORITHM = "HmacSHA256";
    private static final int BINDING_BYTES = 16;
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
        return issue(purpose, username, ttl, null);
    }

    /**
     * Issues a token bound to {@code binding}: an opaque, URL-safe digest of
     * the state the link is allowed to change. {@code null} issues a plain token.
     */
    public String issue(Purpose purpose, String username, Duration ttl, String binding) {
        long expiry = clock.instant().plus(ttl).getEpochSecond();
        String body = purpose.name() + "|" + username + "|" + expiry + (binding == null ? "" : "|" + binding);
        String payload = ENCODER.encodeToString(body.getBytes(StandardCharsets.UTF_8));
        return payload + "." + ENCODER.encodeToString(sign(payload));
    }

    /** A URL-safe digest of some account state, fit for {@link #issue(Purpose, String, Duration, String)}. */
    public static String bindingOf(String state) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest((state == null ? "" : state).getBytes(StandardCharsets.UTF_8));
            return ENCODER.encodeToString(java.util.Arrays.copyOf(digest, BINDING_BYTES));
        } catch (GeneralSecurityException impossible) {
            throw new IllegalStateException("SHA-256 missing", impossible);
        }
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
        if ((parts.length != 3 && parts.length != 4) || !expected.name().equals(parts[0]) || parts[1].isEmpty()) {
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
        return Optional.of(new Claim(expected, parts[1], parts.length == 4 ? parts[3] : null));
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
