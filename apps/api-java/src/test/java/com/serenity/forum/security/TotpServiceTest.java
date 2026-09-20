package com.serenity.forum.security;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The in-house TOTP is validated against the RFC 4226 reference vectors
 * (SHA-1, ASCII secret "12345678901234567890"), the base of RFC 6238.
 */
class TotpServiceTest {

    private final TotpService totp = new TotpService();

    private static final String RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    @Test
    void matchesTheRfc4226ReferenceCodes() {
        long[] steps = { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9 };
        int[] expected = { 755224, 287082, 359152, 969429, 338314, 254676, 287922, 162583, 399871, 520489 };
        for (int i = 0; i < steps.length; i++) {
            assertEquals(expected[i], totp.codeAt(totp.base32DecodeForTests(RFC_SECRET), steps[i]),
                    "paso " + steps[i]);
        }
    }

    @Test
    void acceptsTheCurrentStepAndOneNeighbourButNothingElse() {
        byte[] key = totp.base32DecodeForTests(RFC_SECRET);
        long step = 100_000;
        int current = totp.codeAt(key, step);
        assertTrue(totp.verifyWithFixedStep(key, totp.codeText(key, step), step));
        assertTrue(totp.verifyWithFixedStep(key, totp.codeText(key, step + 1), step));
        assertFalse(totp.verifyWithFixedStep(key, totp.codeText(key, step + 2), step));
        assertFalse(totp.verifyWithFixedStep(key, "00000", step));
        assertFalse(totp.verifyWithFixedStep(key, "abcdef", step));
    }

    @Test
    void generatesUsableRandomSecrets() {
        String secret = totp.newSecret();
        assertEquals(32, secret.length());
        byte[] key = totp.base32DecodeForTests(secret);
        assertEquals(20, key.length);
        long step = java.time.Instant.now().getEpochSecond() / 30;
        assertTrue(totp.codeText(key, step).matches("\\d{6}"));
    }

    @Test
    void eachStepIsConsumedOnceAndTheClockOnlyMovesForward() {
        assertTrue(totp.consume("nube_tinta", 100_000L), "el primer uso de un paso abre la puerta");
        assertFalse(totp.consume("nube_tinta", 100_000L), "el mismo paso, presentado otra vez, no");
        assertFalse(totp.consume("nube_tinta", 99_999L), "un paso por detrás del último aceptado, tampoco");
        assertTrue(totp.consume("nube_tinta", 100_001L), "el paso siguiente sí");
    }

    @Test
    void accountsConsumeTheirOwnStepsApart() {
        assertTrue(totp.consume("nube_tinta", 200_000L));
        assertTrue(totp.consume("apuntes_y_cafe", 200_000L), "otra cuenta no hereda el paso consumido");
        assertFalse(totp.consume("apuntes_y_cafe", 200_000L));
    }

    @Test
    void aCodeThatDoesNotMatchConsumesNothing() {
        assertFalse(totp.verifyOnce("nube_tinta", RFC_SECRET, "000000")
                && totp.verifyOnce("nube_tinta", RFC_SECRET, "000000"));
        assertTrue(totp.consume("nube_tinta", 300_000L),
                "un código errado no gasta el paso que vendrá después");
    }

    @Test
    void theSameRealCodeDoesNotOpenTheDoorTwice() {
        byte[] key = totp.base32DecodeForTests(RFC_SECRET);
        long step = java.time.Instant.now().getEpochSecond() / 30;
        String code = totp.codeText(key, step);

        assertTrue(totp.verifyOnce("reintento", RFC_SECRET, code), "el código en vigor entra");
        assertFalse(totp.verifyOnce("reintento", RFC_SECRET, code), "reenviado, ya no");
        assertTrue(totp.verifyOnce("reintento", RFC_SECRET, totp.codeText(key, step + 1)),
                "el código del paso siguiente sí entra");
    }
}
