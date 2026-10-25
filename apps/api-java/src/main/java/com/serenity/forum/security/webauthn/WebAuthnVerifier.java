package com.serenity.forum.security.webauthn;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.config.WebAuthnProperties;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.Signature;
import java.util.Arrays;
import java.util.Base64;
import java.util.Map;

/**
 * The server half of WebAuthn Level 2 for passkeys as a second factor
 * (ADR 0043), written against the specification rather than a library because
 * the build has no access to one: registration ({@code navigator.credentials.create})
 * and assertion ({@code navigator.credentials.get}) in the order the standard
 * prescribes. Attestation is not verified ({@code attestation: "none"} is
 * requested): the forum trusts the authenticator the member chose, as every
 * consumer site does; what it checks is that the key presented later is the
 * one registered, from this origin, for this challenge, with a human present.
 *
 * <p>Every refusal is a {@link WebAuthnException} with the failed check as its
 * message, for the log; the caller turns it into one uniform answer.
 */
@Component
public class WebAuthnVerifier {

    /** A registration or assertion from an authenticator that behaves. */
    public record Registration(byte[] credentialId, CoseKey key, long signCount, boolean userVerified,
            String aaguid) {
    }

    /** What an accepted assertion tells us to persist. */
    public record Assertion(long signCount, boolean userVerified) {
    }

    private static final int RP_ID_HASH_BYTES = 32;
    private static final int FLAGS_OFFSET = 32;
    private static final int COUNTER_OFFSET = 33;
    private static final int ATTESTED_DATA_OFFSET = 37;
    private static final int AAGUID_BYTES = 16;
    private static final int FLAG_USER_PRESENT = 0x01;
    private static final int FLAG_USER_VERIFIED = 0x04;
    private static final int FLAG_ATTESTED_DATA = 0x40;
    private static final int MAX_CREDENTIAL_ID = 1023;
    private static final int MAX_CLIENT_DATA = 4096;
    private static final int MAX_ATTESTATION = 8192;

    private final WebAuthnProperties properties;
    private final ObjectMapper objectMapper;

    public WebAuthnVerifier(WebAuthnProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public String rpId() {
        return properties.rpId();
    }

    /**
     * Steps 7–21 of registration (§7.1): client data of type {@code webauthn.create}
     * for our challenge and origin, authenticator data for our relying party
     * with a present user and attested credential data, and a public key we can
     * use.
     */
    public Registration verifyRegistration(byte[] clientDataJson, byte[] attestationObject, byte[] challenge) {
        checkClientData(clientDataJson, "webauthn.create", challenge);
        if (attestationObject == null || attestationObject.length == 0 || attestationObject.length > MAX_ATTESTATION) {
            throw new WebAuthnException("attestationObject ausente o desmesurado");
        }
        Object decoded = Cbor.decode(attestationObject);
        if (!(decoded instanceof Map<?, ?> map) || !(map.get("authData") instanceof byte[] authData)) {
            throw new WebAuthnException("attestationObject sin authData");
        }
        int flags = checkAuthenticatorData(authData);
        if ((flags & FLAG_ATTESTED_DATA) == 0 || authData.length < ATTESTED_DATA_OFFSET + AAGUID_BYTES + 2) {
            throw new WebAuthnException("authData sin credencial atestiguada");
        }
        int offset = ATTESTED_DATA_OFFSET;
        String aaguid = hex(Arrays.copyOfRange(authData, offset, offset + AAGUID_BYTES));
        offset += AAGUID_BYTES;
        int idLength = ((authData[offset] & 0xff) << 8) | (authData[offset + 1] & 0xff);
        offset += 2;
        if (idLength == 0 || idLength > MAX_CREDENTIAL_ID || authData.length < offset + idLength) {
            throw new WebAuthnException("identificador de credencial de longitud inválida");
        }
        byte[] credentialId = Arrays.copyOfRange(authData, offset, offset + idLength);
        offset += idLength;
        Cbor.Decoded coseKey = Cbor.decodePrefix(authData, offset);
        CoseKey key = CoseKey.parse(coseKey.value());
        return new Registration(credentialId, key, counter(authData), (flags & FLAG_USER_VERIFIED) != 0, aaguid);
    }

    /**
     * Steps 7–21 of authentication (§7.2): client data of type {@code webauthn.get}
     * for our challenge and origin, authenticator data for our relying party
     * with a present user, a signature by the registered key over
     * {@code authenticatorData || SHA-256(clientDataJSON)}, and a counter that
     * did not go backwards (a clone of the authenticator would).
     */
    public Assertion verifyAssertion(byte[] clientDataJson, byte[] authenticatorData, byte[] signature,
            byte[] challenge, CoseKey key, long storedSignCount) {
        checkClientData(clientDataJson, "webauthn.get", challenge);
        int flags = checkAuthenticatorData(authenticatorData);
        if (signature == null || signature.length == 0) {
            throw new WebAuthnException("firma ausente");
        }
        byte[] signed = new byte[authenticatorData.length + RP_ID_HASH_BYTES];
        System.arraycopy(authenticatorData, 0, signed, 0, authenticatorData.length);
        System.arraycopy(sha256(clientDataJson), 0, signed, authenticatorData.length, RP_ID_HASH_BYTES);
        try {
            Signature verifier = Signature.getInstance(key.signatureAlgorithm());
            verifier.initVerify(key.key());
            verifier.update(signed);
            if (!verifier.verify(signature)) {
                throw new WebAuthnException("firma que no corresponde a la llave registrada");
            }
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new WebAuthnException("firma ilegible: " + e.getMessage());
        }
        long signCount = counter(authenticatorData);
        if ((signCount != 0 || storedSignCount != 0) && signCount <= storedSignCount) {
            throw new WebAuthnException("contador de firmas que no avanza: posible clon del autenticador");
        }
        return new Assertion(signCount, (flags & FLAG_USER_VERIFIED) != 0);
    }

    private void checkClientData(byte[] clientDataJson, String expectedType, byte[] challenge) {
        if (clientDataJson == null || clientDataJson.length == 0 || clientDataJson.length > MAX_CLIENT_DATA) {
            throw new WebAuthnException("clientDataJSON ausente o desmesurado");
        }
        if (challenge == null || challenge.length == 0) {
            throw new WebAuthnException("sin desafío pendiente");
        }
        JsonNode data;
        try {
            data = objectMapper.readTree(new String(clientDataJson, StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new WebAuthnException("clientDataJSON ilegible");
        }
        if (!expectedType.equals(data.path("type").asText())) {
            throw new WebAuthnException("clientData de tipo inesperado: " + data.path("type").asText());
        }
        byte[] presented;
        try {
            presented = Base64.getUrlDecoder().decode(data.path("challenge").asText());
        } catch (IllegalArgumentException e) {
            throw new WebAuthnException("desafío ilegible");
        }
        if (!MessageDigest.isEqual(presented, challenge)) {
            throw new WebAuthnException("desafío que no es el emitido");
        }
        String origin = data.path("origin").asText();
        if (!properties.allowsOrigin(origin)) {
            throw new WebAuthnException("origen no admitido: " + origin);
        }
        if (data.path("crossOrigin").asBoolean(false)) {
            throw new WebAuthnException("ceremonia desde otro origen");
        }
    }

    /** Relying party hash and user presence; returns the flags byte. */
    private int checkAuthenticatorData(byte[] authData) {
        if (authData == null || authData.length < ATTESTED_DATA_OFFSET) {
            throw new WebAuthnException("authenticatorData truncado");
        }
        byte[] rpIdHash = Arrays.copyOfRange(authData, 0, RP_ID_HASH_BYTES);
        if (!MessageDigest.isEqual(rpIdHash, sha256(properties.rpId().getBytes(StandardCharsets.UTF_8)))) {
            throw new WebAuthnException("rpIdHash de otra parte confiada");
        }
        int flags = authData[FLAGS_OFFSET] & 0xff;
        if ((flags & FLAG_USER_PRESENT) == 0) {
            throw new WebAuthnException("sin presencia de la persona");
        }
        return flags;
    }

    private static long counter(byte[] authData) {
        return ((long) (authData[COUNTER_OFFSET] & 0xff) << 24) | ((authData[COUNTER_OFFSET + 1] & 0xff) << 16)
                | ((authData[COUNTER_OFFSET + 2] & 0xff) << 8) | (authData[COUNTER_OFFSET + 3] & 0xff);
    }

    static byte[] sha256(byte[] input) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(input);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            out.append(Character.forDigit((b >> 4) & 0xf, 16)).append(Character.forDigit(b & 0xf, 16));
        }
        return out.toString();
    }
}
