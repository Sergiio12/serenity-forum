package com.serenity.forum.auth;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A software authenticator for the tests: a P-256 key pair that answers the
 * two WebAuthn ceremonies exactly as a platform authenticator would (minus
 * the attestation, which the forum does not ask for). The CBOR encoder is the
 * mirror of the production decoder, kept in the tests on purpose: production
 * never needs to write CBOR.
 */
public final class FakeAuthenticator {

    static final byte FLAG_UP = 0x01;
    static final byte FLAG_UV = 0x04;
    static final byte FLAG_AT = 0x40;

    final KeyPair keyPair;
    final byte[] credentialId = new byte[16];
    long counter;

    public FakeAuthenticator() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
            generator.initialize(new ECGenParameterSpec("secp256r1"));
            keyPair = generator.generateKeyPair();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        new SecureRandom().nextBytes(credentialId);
    }

    public String credentialIdBase64() {
        return b64(credentialId);
    }

    static String b64(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static byte[] unb64(String text) {
        return Base64.getUrlDecoder().decode(text);
    }

    static byte[] clientData(String type, String challenge, String origin) {
        return ("{\"type\":\"" + type + "\",\"challenge\":\"" + challenge + "\",\"origin\":\"" + origin
                + "\",\"crossOrigin\":false}").getBytes(StandardCharsets.UTF_8);
    }

    /** {@code attestationObject} with {@code fmt: none} for a registration against {@code rpId}. */
    byte[] attestationObject(String rpId, int flags) {
        Map<Object, Object> cose = new LinkedHashMap<>();
        ECPublicKey ec = (ECPublicKey) keyPair.getPublic();
        cose.put(1L, 2L);
        cose.put(3L, -7L);
        cose.put(-1L, 1L);
        cose.put(-2L, fixed(ec.getW().getAffineX()));
        cose.put(-3L, fixed(ec.getW().getAffineY()));
        ByteArrayOutputStream authData = new ByteArrayOutputStream();
        authData.writeBytes(sha256(rpId));
        authData.write(flags);
        authData.writeBytes(counterBytes());
        authData.writeBytes(new byte[16]);
        authData.write(0);
        authData.write(credentialId.length);
        authData.writeBytes(credentialId);
        authData.writeBytes(cbor(cose));
        Map<Object, Object> attestation = new LinkedHashMap<>();
        attestation.put("fmt", "none");
        attestation.put("attStmt", new LinkedHashMap<>());
        attestation.put("authData", authData.toByteArray());
        return cbor(attestation);
    }

    /** Authenticator data of an assertion (no attested credential). */
    byte[] authenticatorData(String rpId, int flags) {
        ByteArrayOutputStream authData = new ByteArrayOutputStream();
        authData.writeBytes(sha256(rpId));
        authData.write(flags);
        authData.writeBytes(counterBytes());
        return authData.toByteArray();
    }

    byte[] sign(byte[] authenticatorData, byte[] clientDataJson) {
        try {
            Signature signature = Signature.getInstance("SHA256withECDSA");
            signature.initSign(keyPair.getPrivate());
            signature.update(authenticatorData);
            signature.update(sha256(clientDataJson));
            return signature.sign();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** JSON body for {@code POST /api/auth/passkeys}. */
    public String registrationBody(String label, String rpId, String challenge, String origin) {
        byte[] client = clientData("webauthn.create", challenge, origin);
        return "{\"label\":\"" + label + "\",\"credential\":{\"id\":\"" + credentialIdBase64()
                + "\",\"type\":\"public-key\","
                + "\"response\":{\"clientDataJSON\":\"" + b64(client) + "\",\"attestationObject\":\""
                + b64(attestationObject(rpId, FLAG_UP | FLAG_UV | FLAG_AT)) + "\",\"transports\":[\"internal\"]}}}";
    }

    /** JSON body for {@code POST /api/auth/login/passkey} after bumping the counter. */
    public String assertionBody(String challengeToken, String rpId, String challenge, String origin) {
        counter++;
        byte[] client = clientData("webauthn.get", challenge, origin);
        byte[] authData = authenticatorData(rpId, FLAG_UP | FLAG_UV);
        return "{\"challengeToken\":\"" + challengeToken + "\",\"credential\":{\"id\":\"" + credentialIdBase64()
                + "\",\"response\":{\"clientDataJSON\":\"" + b64(client) + "\",\"authenticatorData\":\"" + b64(authData)
                + "\",\"signature\":\"" + b64(sign(authData, client)) + "\"}}}";
    }

    private byte[] counterBytes() {
        return new byte[] {(byte) (counter >> 24), (byte) (counter >> 16), (byte) (counter >> 8), (byte) counter};
    }

    private static byte[] fixed(BigInteger value) {
        byte[] raw = value.toByteArray();
        byte[] out = new byte[32];
        int skip = Math.max(0, raw.length - 32);
        System.arraycopy(raw, skip, out, 32 - (raw.length - skip), raw.length - skip);
        return out;
    }

    static byte[] sha256(String text) {
        return sha256(text.getBytes(StandardCharsets.UTF_8));
    }

    static byte[] sha256(byte[] bytes) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(bytes);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    // ── minimal CBOR encoder ───────────────────────────────────────────────

    static byte[] cbor(Object value) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        write(out, value);
        return out.toByteArray();
    }

    private static void write(ByteArrayOutputStream out, Object value) {
        if (value instanceof Long n) {
            if (n >= 0) {
                head(out, 0, n);
            } else {
                head(out, 1, -1 - n);
            }
        } else if (value instanceof byte[] bytes) {
            head(out, 2, bytes.length);
            out.writeBytes(bytes);
        } else if (value instanceof String text) {
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            head(out, 3, bytes.length);
            out.writeBytes(bytes);
        } else if (value instanceof List<?> list) {
            head(out, 4, list.size());
            list.forEach(item -> write(out, item));
        } else if (value instanceof Map<?, ?> map) {
            head(out, 5, map.size());
            map.forEach((k, v) -> {
                write(out, k);
                write(out, v);
            });
        } else {
            throw new IllegalArgumentException("no sé codificar " + value);
        }
    }

    private static void head(ByteArrayOutputStream out, int major, long argument) {
        int shifted = major << 5;
        if (argument < 24) {
            out.write(shifted | (int) argument);
        } else if (argument < 256) {
            out.write(shifted | 24);
            out.write((int) argument);
        } else if (argument < 65536) {
            out.write(shifted | 25);
            out.write((int) (argument >> 8));
            out.write((int) argument);
        } else {
            out.write(shifted | 26);
            out.write((int) (argument >> 24));
            out.write((int) (argument >> 16));
            out.write((int) (argument >> 8));
            out.write((int) argument);
        }
    }
}
