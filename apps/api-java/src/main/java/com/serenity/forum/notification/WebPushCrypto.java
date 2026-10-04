package com.serenity.forum.notification;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.ECPoint;
import java.util.Arrays;
import java.util.Base64;

/**
 * RFC 8291 aes128gcm payload encryption using only JDK cryptography.
 *
 * <p>Keeping this small implementation in the repository avoids adding a
 * Web Push library with its own dependency tree. The browser subscription key
 * never leaves this class and the encrypted body is ready for the push
 * provider's {@code application/octet-stream} endpoint.</p>
 */
final class WebPushCrypto {

    private static final int P256_BYTES = 32;
    private static final int PUBLIC_KEY_BYTES = 65;
    private static final int SALT_BYTES = 16;
    private static final int RECORD_SIZE = 4096;

    private WebPushCrypto() {
    }

    /**
     * Returns whether the configured VAPID material is a matching P-256 pair.
     * Checking only the lengths would let a copied public key pass startup and
     * make every provider request fail later with an opaque authentication error.
     */
    static boolean isValidVapid(String publicKey, String privateKey) {
        try {
            byte[] publicBytes = Base64.getUrlDecoder().decode(publicKey.trim());
            byte[] privateBytes = Base64.getUrlDecoder().decode(privateKey.trim());
            if (privateBytes.length != P256_BYTES) {
                return false;
            }
            PublicKey configuredPublic = publicKey(publicBytes);
            PrivateKey configuredPrivate = privateKey(privateBytes);
            byte[] challenge = "serenity-vapid-configuration".getBytes(StandardCharsets.US_ASCII);
            Signature signature = Signature.getInstance("SHA256withECDSA");
            signature.initSign(configuredPrivate);
            signature.update(challenge);
            byte[] proof = signature.sign();
            signature.initVerify(configuredPublic);
            signature.update(challenge);
            return signature.verify(proof);
        } catch (Exception invalid) {
            return false;
        }
    }

    /** Encrypts one notification for the browser subscription. */
    static byte[] encrypt(byte[] plaintext, byte[] subscriberPublicBytes, byte[] authSecret,
            java.security.SecureRandom random) throws GeneralSecurityException {
        if (subscriberPublicBytes.length != PUBLIC_KEY_BYTES || authSecret.length != 16) {
            throw new GeneralSecurityException("La suscripción push no tiene claves válidas");
        }
        PublicKey subscriber = publicKey(subscriberPublicBytes);

        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair sender = generator.generateKeyPair();
        byte[] senderPublic = publicKeyBytes(sender);
        byte[] sharedSecret = sharedSecret(sender, subscriber);

        byte[] authPrk = hkdfExtract(authSecret, sharedSecret);
        byte[] keyInfo = concat("WebPush: info\0".getBytes(StandardCharsets.UTF_8),
                subscriberPublicBytes, senderPublic);
        byte[] ikm = hkdfExpand(authPrk, keyInfo, 32);
        byte[] salt = new byte[SALT_BYTES];
        random.nextBytes(salt);
        byte[] prk = hkdfExtract(salt, ikm);
        byte[] cek = hkdfExpand(prk, "Content-Encoding: aes128gcm\0".getBytes(StandardCharsets.UTF_8), 16);
        byte[] nonce = hkdfExpand(prk, "Content-Encoding: nonce\0".getBytes(StandardCharsets.UTF_8), 12);

        byte[] padded = Arrays.copyOf(plaintext, plaintext.length + 1);
        padded[padded.length - 1] = 2;
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
        byte[] encrypted = cipher.doFinal(padded);

        ByteArrayOutputStream body = new ByteArrayOutputStream(SALT_BYTES + 4 + 1 + PUBLIC_KEY_BYTES
                + encrypted.length);
        body.writeBytes(salt);
        body.writeBytes(ByteBuffer.allocate(4).putInt(RECORD_SIZE).array());
        body.write(PUBLIC_KEY_BYTES);
        body.writeBytes(senderPublic);
        body.writeBytes(encrypted);
        return body.toByteArray();
    }

    /** Decodes a public P-256 point supplied in the browser's uncompressed form. */
    static PublicKey publicKey(byte[] bytes) throws GeneralSecurityException {
        if (bytes.length != PUBLIC_KEY_BYTES || bytes[0] != 4) {
            throw new GeneralSecurityException("La clave pública no es un punto P-256");
        }
        return KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(
                new ECPoint(new BigInteger(1, Arrays.copyOfRange(bytes, 1, 33)),
                        new BigInteger(1, Arrays.copyOfRange(bytes, 33, 65))), curve()));
    }

    /** Builds the JDK private-key object from a raw P-256 scalar. */
    static PrivateKey privateKey(byte[] scalar) throws GeneralSecurityException {
        if (scalar.length != P256_BYTES) {
            throw new GeneralSecurityException("La clave privada no es P-256");
        }
        ECParameterSpec parameters = curve();
        BigInteger value = new BigInteger(1, scalar);
        if (value.signum() == 0 || value.compareTo(parameters.getOrder()) >= 0) {
            throw new GeneralSecurityException("El escalar privado P-256 está fuera de rango");
        }
        return KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(value, parameters));
    }

    /** Returns an uncompressed 65-byte P-256 public point. */
    static byte[] publicKeyBytes(KeyPair pair) {
        java.security.interfaces.ECPublicKey key = (java.security.interfaces.ECPublicKey) pair.getPublic();
        return concat(new byte[]{4}, fixed(key.getW().getAffineX()), fixed(key.getW().getAffineY()));
    }

    /** Derives the ECDH secret between the ephemeral sender and subscriber. */
    private static byte[] sharedSecret(KeyPair sender, PublicKey subscriber) throws GeneralSecurityException {
        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(sender.getPrivate());
        agreement.doPhase(subscriber, true);
        return agreement.generateSecret();
    }

    private static ECParameterSpec curve() throws GeneralSecurityException {
        AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
        parameters.init(new ECGenParameterSpec("secp256r1"));
        return parameters.getParameterSpec(ECParameterSpec.class);
    }

    private static byte[] hkdfExtract(byte[] salt, byte[] input) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(salt, "HmacSHA256"));
        return mac.doFinal(input);
    }

    private static byte[] hkdfExpand(byte[] prk, byte[] info, int length) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(prk, "HmacSHA256"));
        ByteArrayOutputStream output = new ByteArrayOutputStream(length);
        byte[] previous = new byte[0];
        for (int counter = 1; output.size() < length; counter++) {
            mac.reset();
            mac.update(previous);
            mac.update(info);
            mac.update((byte) counter);
            previous = mac.doFinal();
            output.writeBytes(previous);
        }
        return Arrays.copyOf(output.toByteArray(), length);
    }

    private static byte[] fixed(BigInteger value) {
        byte[] source = value.toByteArray();
        int sourceOffset = source.length > P256_BYTES ? source.length - P256_BYTES : 0;
        byte[] result = new byte[P256_BYTES];
        System.arraycopy(source, sourceOffset, result, P256_BYTES - (source.length - sourceOffset),
                source.length - sourceOffset);
        return result;
    }

    private static byte[] concat(byte[]... values) {
        int length = 0;
        for (byte[] value : values) {
            length += value.length;
        }
        byte[] result = new byte[length];
        int offset = 0;
        for (byte[] value : values) {
            System.arraycopy(value, 0, result, offset, value.length);
            offset += value.length;
        }
        return result;
    }
}
