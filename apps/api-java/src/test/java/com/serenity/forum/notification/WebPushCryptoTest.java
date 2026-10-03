package com.serenity.forum.notification;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Guards the wire shape of RFC 8291 aes128gcm records: a regression here would
 * leave apparently successful provider requests unreadable by browsers.
 */
class WebPushCryptoTest {

    @Test
    void writesSaltRecordSizeKeyIdAndEncryptedPaddedPayload() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair subscriber = generator.generateKeyPair();
        byte[] subscriberPublic = WebPushCrypto.publicKeyBytes(subscriber);
        byte[] auth = new byte[16];
        new SecureRandom().nextBytes(auth);

        byte[] body = WebPushCrypto.encrypt("hola push".getBytes(StandardCharsets.UTF_8),
                subscriberPublic, auth, new SecureRandom());

        assertThat(body).hasSizeGreaterThan(16 + 4 + 1 + 65 + 9 + 16);
        assertThat(Arrays.copyOfRange(body, 16, 20)).containsExactly(0, 0, 16, 0);
        assertThat(body[20]).isEqualTo((byte) 65);
        assertThat(body[21]).isEqualTo((byte) 4);
        // AES-GCM appends a 16-byte authentication tag, and the plaintext has
        // one extra delimiter byte required by the record format.
        assertThat(body.length).isEqualTo(16 + 4 + 1 + 65 + 9 + 1 + 16);
    }

    @Test
    void rejectsACompressedOrMalformedSubscriberPoint() {
        byte[] compressed = new byte[33];
        compressed[0] = 2;

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> WebPushCrypto.encrypt(
                new byte[]{1}, compressed, new byte[16], new SecureRandom()))
                .isInstanceOf(java.security.GeneralSecurityException.class);
    }
}
