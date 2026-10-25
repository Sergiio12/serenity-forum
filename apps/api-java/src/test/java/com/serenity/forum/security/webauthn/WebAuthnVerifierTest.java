package com.serenity.forum.security.webauthn;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.config.WebAuthnProperties;
import org.junit.jupiter.api.Test;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPublicKey;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The parsers behind the ceremonies refuse what they do not understand instead of guessing. */
class WebAuthnVerifierTest {

    @Test
    void cborReadsWhatAuthenticatorsEmitAndNothingElse() {
        byte[] encoded = new byte[] {
            (byte) 0xa3, 0x63, 'f', 'm', 't', 0x64, 'n', 'o', 'n', 'e',
            0x20, 0x18, 0x2a,             // -1 → 42
            0x01, (byte) 0x82, 0x00, (byte) 0xf5, // 1 → [0, true]
        };
        Object decoded = Cbor.decode(encoded);
        assertThat(decoded).isInstanceOf(Map.class);
        Map<?, ?> map = (Map<?, ?>) decoded;
        assertThat(map.get("fmt")).isEqualTo("none");
        assertThat(map.get(-1L)).isEqualTo(42L);
        assertThat(map.get(1L)).isEqualTo(java.util.List.of(0L, Boolean.TRUE));
        assertThat(map.keySet()).hasSize(3);

        assertThatThrownBy(() -> Cbor.decode(new byte[] {0x42, 0x01})).hasMessageContaining("truncado");
        assertThatThrownBy(() -> Cbor.decode(new byte[] {0x5f})).hasMessageContaining("indefinida");
        assertThatThrownBy(() -> Cbor.decode(new byte[] {(byte) 0xc0, 0x00})).hasMessageContaining("etiqueta");
        assertThatThrownBy(() -> Cbor.decode(new byte[] {(byte) 0xfa, 0, 0, 0, 0})).hasMessageContaining("flotante");
        assertThatThrownBy(() -> Cbor.decode(new byte[] {0x00, 0x00})).hasMessageContaining("sobrantes");
        byte[] deep = new byte[12];
        java.util.Arrays.fill(deep, (byte) 0x81);
        assertThatThrownBy(() -> Cbor.decode(deep)).hasMessageContaining("anidado");
    }

    @Test
    void coseKeysOutsideTheTwoSupportedShapesAreRefused() throws Exception {
        Map<Object, Object> ed25519 = new LinkedHashMap<>();
        ed25519.put(1L, 1L);
        ed25519.put(3L, -8L);
        assertThatThrownBy(() -> CoseKey.parse(ed25519)).hasMessageContaining("algoritmo COSE no admitido");

        Map<Object, Object> offCurve = new LinkedHashMap<>();
        offCurve.put(1L, 2L);
        offCurve.put(3L, -7L);
        offCurve.put(-1L, 1L);
        offCurve.put(-2L, new byte[32]);
        offCurve.put(-3L, new byte[32]);
        assertThatThrownBy(() -> CoseKey.parse(offCurve)).hasMessageContaining("no está en la curva");

        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(1024);
        RSAPublicKey weak = (RSAPublicKey) generator.generateKeyPair().getPublic();
        Map<Object, Object> rsa = new LinkedHashMap<>();
        rsa.put(1L, 3L);
        rsa.put(3L, -257L);
        rsa.put(-1L, unsigned(weak.getModulus()));
        rsa.put(-2L, unsigned(weak.getPublicExponent()));
        assertThatThrownBy(() -> CoseKey.parse(rsa)).hasMessageContaining("RSA demasiado corta");

        generator.initialize(2048);
        RSAPublicKey fine = (RSAPublicKey) generator.generateKeyPair().getPublic();
        rsa.put(-1L, unsigned(fine.getModulus()));
        CoseKey parsed = CoseKey.parse(rsa);
        assertThat(parsed.algorithm()).isEqualTo(CoseKey.RS256);
        assertThat(parsed.signatureAlgorithm()).isEqualTo("SHA256withRSA");
        assertThat(CoseKey.fromEncoded(parsed.key().getEncoded(), CoseKey.RS256).key()).isEqualTo(parsed.key());
    }

    @Test
    void originsFollowThePublicUrlUnlessConfigured() {
        WebAuthnProperties defaults = new WebAuthnProperties(null, null, "https://foro.ejemplo.org/");
        assertThat(defaults.rpId()).isEqualTo("foro.ejemplo.org");
        assertThat(defaults.origins()).containsExactly("https://foro.ejemplo.org");
        assertThat(defaults.allowsOrigin("https://foro.ejemplo.org")).isTrue();
        assertThat(defaults.allowsOrigin("https://foro.ejemplo.org.evil.example")).isFalse();
        assertThat(defaults.allowsOrigin("http://localhost:4200")).isFalse();

        WebAuthnProperties dev = new WebAuthnProperties("", List.of(), "http://localhost:4200");
        assertThat(dev.allowsOrigin("http://localhost:4310")).isTrue();
        assertThat(dev.allowsOrigin("https://localhost.evil.example")).isFalse();
        assertThat(dev.allowsOrigin(null)).isFalse();

        WebAuthnProperties explicit = new WebAuthnProperties("Ejemplo.org",
                List.of("https://foro.ejemplo.org", " https://www.ejemplo.org/entrar "), "https://x.example");
        assertThat(explicit.rpId()).isEqualTo("ejemplo.org");
        assertThat(explicit.origins()).containsExactly("https://foro.ejemplo.org", "https://www.ejemplo.org");

        // An origin outside the rp-id would be refused by every browser: better to fail at start-up.
        assertThatThrownBy(() -> new WebAuthnProperties("ejemplo.org", List.of("https://foro.otro.org"), null))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("rp-id");
        assertThatThrownBy(() -> new WebAuthnProperties("foro.ejemplo.org", null, "https://ejemplo.org"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void clientDataMustBeOursBeforeAnyCryptography() {
        WebAuthnVerifier verifier = new WebAuthnVerifier(
                new WebAuthnProperties(null, null, "http://localhost:4200"), new ObjectMapper());
        byte[] challenge = "reto".getBytes(StandardCharsets.UTF_8);
        String encoded = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(challenge);
        byte[] wrongType = ("{\"type\":\"webauthn.get\",\"challenge\":\"" + encoded
                + "\",\"origin\":\"http://localhost:4200\"}").getBytes(StandardCharsets.UTF_8);
        assertThatThrownBy(() -> verifier.verifyRegistration(wrongType, new byte[] {(byte) 0xa0}, challenge))
                .hasMessageContaining("tipo inesperado");
        byte[] crossOrigin = ("{\"type\":\"webauthn.create\",\"challenge\":\"" + encoded
                + "\",\"origin\":\"http://localhost:4200\",\"crossOrigin\":true}").getBytes(StandardCharsets.UTF_8);
        assertThatThrownBy(() -> verifier.verifyRegistration(crossOrigin, new byte[] {(byte) 0xa0}, challenge))
                .hasMessageContaining("otro origen");
        byte[] fine = ("{\"type\":\"webauthn.create\",\"challenge\":\"" + encoded
                + "\",\"origin\":\"http://localhost:4200\"}").getBytes(StandardCharsets.UTF_8);
        assertThatThrownBy(() -> verifier.verifyRegistration(fine, new byte[] {(byte) 0xa0}, challenge))
                .hasMessageContaining("sin authData");
        assertThatThrownBy(() -> verifier.verifyRegistration(fine, new byte[] {(byte) 0xa0}, new byte[0]))
                .hasMessageContaining("sin desafío");
    }

    private static byte[] unsigned(BigInteger value) {
        byte[] raw = value.toByteArray();
        return raw[0] == 0 ? java.util.Arrays.copyOfRange(raw, 1, raw.length) : raw;
    }
}
