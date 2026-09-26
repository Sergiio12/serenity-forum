package com.serenity.forum.security;

import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Time-based one-time passwords (RFC 6238) written in house: no third-party
 * library. SHA-1 HMAC over 30-second steps, six digits, with a one-step
 * verification window to absorb small clock drifts.
 */
@Service
public class TotpService {

    /** RFC 4648 alphabet without padding, lowercase-insensitive on decode. */
    private static final char[] BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".toCharArray();

    /** One literal backslash, kept out of regex literals for clarity. */
    private static final String BS = "\\";

    private static final int SECRET_BYTES = 20;
    private static final long STEP_SECONDS = 30;
    private static final int CODE_DIGITS = 6;
    private static final int VERIFY_WINDOW_STEPS = 1;

    private final SecureRandom random = new SecureRandom();

    /** The last step each account consumed; see {@link #verifyOnce}. */
    private final Map<String, Long> consumedSteps = new ConcurrentHashMap<>();

    /** Generates a random Base32 shared secret (160 bits, as RFC 4226 suggests). */
    public String newSecret() {
        byte[] raw = new byte[SECRET_BYTES];
        random.nextBytes(raw);
        return base32Encode(raw);
    }

    /** The otpauth URI authenticator apps expect when adding the account. */
    public String otpauthUri(String username, String secret) {
        return "otpauth://totp/Serenity:" + username + "?secret=" + secret + "&issuer=Serenity";
    }

    /**
     * Constant-time check of a six-digit code against the current step or one
     * of its neighbours. Any format anomaly is simply a rejection.
     */
    public boolean verify(String secret, String code) {
        return matchedStep(secret, code) >= 0;
    }

    /**
     * Verifies a code that opens a session and consumes it: the same step never
     * opens the door twice and the clock only moves forward. RFC 6238 asks the
     * verifier not to accept a second attempt of an OTP it already accepted;
     * without that, a code seen by somebody else —over a shoulder, or relayed by
     * a phishing site that proxies the sign-in— stays usable for the rest of its
     * window.
     *
     * <p>The bookkeeping is keyed by accounts that have already proved their
     * password, so it grows with the members who use a second factor and not with
     * whoever calls the endpoint.</p>
     */
    public boolean verifyOnce(String account, String secret, String code) {
        long matched = matchedStep(secret, code);
        // A wrong code consumes nothing: only a step that matched is spent.
        return matched >= 0 && consume(account, matched);
    }

    /**
     * Records a step as used and says whether it still was unused. The clock of
     * an account only moves forward, so a step already consumed —or one behind
     * it— is refused however many times it is presented.
     */
    boolean consume(String account, long matchedStep) {
        boolean[] accepted = new boolean[1];
        consumedSteps.compute(account, (ignored, previous) -> {
            if (previous != null && matchedStep <= previous) {
                return previous;
            }
            accepted[0] = true;
            return matchedStep;
        });
        return accepted[0];
    }

    /** The step whose code matches the candidate, or {@code -1} when none does. */
    private long matchedStep(String secret, String code) {
        if (secret == null || secret.isBlank() || code == null || !code.matches(BS + "d{6}")) {
            return -1L;
        }
        byte[] key = base32Decode(secret);
        if (key.length == 0) {
            return -1L;
        }
        long currentStep = Instant.now().getEpochSecond() / STEP_SECONDS;
        for (int drift = -VERIFY_WINDOW_STEPS; drift <= VERIFY_WINDOW_STEPS; drift++) {
            if (MessageDigest.isEqual(codeText(key, currentStep + drift).getBytes(StandardCharsets.US_ASCII),
                    code.getBytes(StandardCharsets.US_ASCII))) {
                return currentStep + drift;
            }
        }
        return -1L;
    }

    /** The six-digit code as the authenticator apps show it: zero padded. */
    public String codeText(byte[] key, long step) {
        return String.format("%06d", codeAt(key, step));
    }

    /** The six-digit code of one 30-second step, for tests and verification. */
    public int codeAt(byte[] key, long step) {
        byte[] counter = new byte[8];
        long value = step;
        for (int i = 7; i >= 0; i--) {
            counter[i] = (byte) value;
            value >>>= 8;
        }
        Mac mac;
        try {
            mac = Mac.getInstance("HmacSHA1");
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("HmacSHA1 missing", impossible);
        }
        try {
            mac.init(new SecretKeySpec(key, "HmacSHA1"));
        } catch (InvalidKeyException impossible) {
            throw new IllegalStateException("HmacSHA1 key rejected", impossible);
        }
        byte[] hash = mac.doFinal(counter);
        int offset = hash[hash.length - 1] & 0x0F;
        int binary = ((hash[offset] & 0x7F) << 24) | ((hash[offset + 1] & 0xFF) << 16)
                | ((hash[offset + 2] & 0xFF) << 8) | (hash[offset + 3] & 0xFF);
        return binary % 1_000_000;
    }

    private String base32Encode(byte[] data) {
        StringBuilder out = new StringBuilder((data.length * 8 + 4) / 5);
        int buffer = 0;
        int bits = 0;
        for (byte item : data) {
            buffer = (buffer << 8) | (item & 0xFF);
            bits += 8;
            while (bits >= 5) {
                out.append(BASE32[(buffer >>> (bits - 5)) & 0x1F]);
                bits -= 5;
            }
        }
        if (bits > 0) {
            out.append(BASE32[(buffer << (5 - bits)) & 0x1F]);
        }
        return out.toString();
    }

    /** Test hook: the decoder is part of the RFC conformance surface. */
    byte[] base32DecodeForTests(String text) {
        return base32Decode(text);
    }

    /** Test hook: verification pinned to a fixed step (no wall clock). */
    boolean verifyWithFixedStep(byte[] key, String code, long step) {
        if (code == null || !code.matches(BS + "d{6}")) {
            return false;
        }
        for (int drift = -VERIFY_WINDOW_STEPS; drift <= VERIFY_WINDOW_STEPS; drift++) {
            if (MessageDigest.isEqual(codeText(key, step + drift).getBytes(StandardCharsets.US_ASCII),
                    code.getBytes(StandardCharsets.US_ASCII))) {
                return true;
            }
        }
        return false;
    }

    private byte[] base32Decode(String text) {
        String clean = text.trim().replace("=", "").replace(" ", "").toUpperCase(Locale.ROOT);
        byte[] out = new byte[clean.length() * 5 / 8];
        int buffer = 0;
        int bits = 0;
        int written = 0;
        for (char item : clean.toCharArray()) {
            int value = base32Value(item);
            if (value < 0) {
                return new byte[0];
            }
            buffer = (buffer << 5) | value;
            bits += 5;
            if (bits >= 8) {
                out[written++] = (byte) (buffer >>> (bits - 8));
                bits -= 8;
            }
        }
        if (written == out.length) {
            return out;
        }
        return java.util.Arrays.copyOf(out, written);
    }

    private int base32Value(char item) {
        for (int i = 0; i < BASE32.length; i++) {
            if (BASE32[i] == item) {
                return i;
            }
        }
        return -1;
    }
}
