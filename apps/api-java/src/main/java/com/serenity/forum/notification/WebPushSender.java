package com.serenity.forum.notification;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.InetAddress;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECPrivateKeySpec;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Sends one encrypted Web Push request to a provider endpoint.
 *
 * <p>There is no provider SDK here: the endpoint speaks the standard Web Push
 * protocol, VAPID authenticates the application, and the body is encrypted by
 * {@link WebPushCrypto}. A failed provider is intentionally a failed delivery,
 * not a failed forum action.</p>
 */
@Component
public class WebPushSender {

    private static final Logger log = LoggerFactory.getLogger(WebPushSender.class);
    private static final int REQUEST_TIMEOUT_MILLIS = 5000;
    private static final int VAPID_EXPIRATION_HOURS = 12;
    private final AppProperties.Push properties;
    private final ObjectMapper objectMapper;
    private final SecureRandom random = new SecureRandom();

    public WebPushSender(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties.push() == null ? AppProperties.Push.disabled() : properties.push();
        this.objectMapper = objectMapper;
    }

    /** Whether delivery has enough configuration to be attempted. */
    public boolean enabled() {
        return properties.enabled() && properties.publicKey() != null && !properties.publicKey().isBlank()
                && properties.privateKey() != null && !properties.privateKey().isBlank()
                && properties.subject() != null && !properties.subject().isBlank()
                && WebPushCrypto.isValidVapid(properties.publicKey(), properties.privateKey());
    }

    /** Sends a notification and classifies gone endpoints for later revocation. */
    public DeliveryResult send(PushSubscription subscription, PushDeliveryService.Payload payload) {
        if (!enabled()) {
            return DeliveryResult.SKIPPED;
        }
        HttpURLConnection connection = null;
        try {
            URI endpoint = URI.create(subscription.getEndpoint());
            if (!safeEndpoint(endpoint)) {
                return DeliveryResult.FAILED;
            }
            byte[] subscriberKey = decode(subscription.getP256dh());
            byte[] auth = decode(subscription.getAuth());
            byte[] body = WebPushCrypto.encrypt(objectMapper.writeValueAsBytes(payload), subscriberKey, auth, random);
            connection = (HttpURLConnection) new URL(subscription.getEndpoint()).openConnection();
            connection.setRequestMethod("POST");
            connection.setInstanceFollowRedirects(false);
            connection.setDoOutput(true);
            connection.setConnectTimeout(REQUEST_TIMEOUT_MILLIS);
            connection.setReadTimeout(REQUEST_TIMEOUT_MILLIS);
            connection.setFixedLengthStreamingMode(body.length);
            connection.setRequestProperty("TTL", Integer.toString(Math.max(0, properties.ttlSeconds())));
            connection.setRequestProperty("Urgency", "normal");
            connection.setRequestProperty("Content-Type", "application/octet-stream");
            connection.setRequestProperty("Content-Encoding", "aes128gcm");
            connection.setRequestProperty("Authorization", "vapid t=" + vapidToken(endpoint) + ", k="
                    + properties.publicKey().trim());
            try (OutputStream output = connection.getOutputStream()) {
                output.write(body);
            }
            int status = connection.getResponseCode();
            closeResponse(connection, status);
            if (status == 404 || status == 410) {
                return DeliveryResult.EXPIRED;
            }
            return status >= 200 && status < 300 ? DeliveryResult.DELIVERED : DeliveryResult.FAILED;
        } catch (Exception failure) {
            // Endpoint URLs and provider responses can contain account-specific
            // material. Keep it out of logs; the in-app notification remains
            // delivered even if this optional channel cannot be reached.
            log.debug("Web Push delivery failed: {}", failure.getClass().getSimpleName());
            return DeliveryResult.FAILED;
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    /** Outcomes understood by the delivery worker. */
    public enum DeliveryResult {
        DELIVERED,
        EXPIRED,
        FAILED,
        SKIPPED
    }

    /**
     * Browser endpoints are user input, so delivery also guards the API's
     * outbound socket against loopback, link-local and private-network SSRF.
     * The check is repeated at send time because DNS can change after signup.
     */
    private static boolean safeEndpoint(URI endpoint) {
        if (!"https".equalsIgnoreCase(endpoint.getScheme()) || endpoint.getHost() == null
                || endpoint.getUserInfo() != null
                || (endpoint.getPort() != -1 && endpoint.getPort() != 443)) {
            return false;
        }
        try {
            for (InetAddress address : InetAddress.getAllByName(endpoint.getHost())) {
                if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                        || address.isSiteLocalAddress() || address.isMulticastAddress()) {
                    return false;
                }
            }
            return true;
        } catch (java.net.UnknownHostException unresolved) {
            return false;
        }
    }

    private String vapidToken(URI endpoint) throws Exception {
        String header = base64Json(Map.of("typ", "JWT", "alg", "ES256"));
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("aud", endpoint.getScheme() + "://" + endpoint.getAuthority());
        claims.put("exp", Instant.now().plus(VAPID_EXPIRATION_HOURS, ChronoUnit.HOURS).getEpochSecond());
        claims.put("sub", properties.subject().trim());
        String body = base64Json(claims);
        String unsigned = header + "." + body;

        Signature signature = Signature.getInstance("SHA256withECDSA");
        signature.initSign(vapidPrivateKey());
        signature.update(unsigned.getBytes(StandardCharsets.US_ASCII));
        return base64Url(derToJose(signature.sign()));
    }

    private String base64Json(Object value) throws IOException {
        return base64Url(objectMapper.writeValueAsBytes(value));
    }

    private PrivateKey vapidPrivateKey() throws Exception {
        byte[] scalar = decode(properties.privateKey().trim());
        if (scalar.length != 32) {
            throw new IllegalArgumentException("La clave privada VAPID no es P-256");
        }
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair parameters = generator.generateKeyPair();
        java.security.interfaces.ECPrivateKey template =
                (java.security.interfaces.ECPrivateKey) parameters.getPrivate();
        return KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(new BigInteger(1, scalar),
                template.getParams()));
    }

    private static byte[] decode(String value) {
        return Base64.getUrlDecoder().decode(value);
    }

    private static String base64Url(byte[] value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value);
    }

    /** Converts the JDK DER ECDSA signature to the JOSE r || s form. */
    private static byte[] derToJose(byte[] der) {
        if (der.length < 8 || der[0] != 0x30) {
            throw new IllegalArgumentException("Firma ECDSA inválida");
        }
        int index = 2;
        if (der[1] > 0x80) {
            int lengthBytes = der[1] & 0x7f;
            index += lengthBytes;
        }
        if (der[index++] != 0x02) {
            throw new IllegalArgumentException("Firma ECDSA inválida");
        }
        int rLength = der[index++];
        byte[] r = java.util.Arrays.copyOfRange(der, index, index + rLength);
        index += rLength;
        if (der[index++] != 0x02) {
            throw new IllegalArgumentException("Firma ECDSA inválida");
        }
        int sLength = der[index++];
        byte[] s = java.util.Arrays.copyOfRange(der, index, index + sLength);
        return concat32(r, s);
    }

    private static byte[] concat32(byte[] first, byte[] second) {
        byte[] result = new byte[64];
        copyInteger(first, result, 0);
        copyInteger(second, result, 32);
        return result;
    }

    private static void copyInteger(byte[] source, byte[] target, int offset) {
        int sourceOffset = source.length > 32 ? source.length - 32 : 0;
        int length = source.length - sourceOffset;
        System.arraycopy(source, sourceOffset, target, offset + 32 - length, length);
    }

    private static void closeResponse(HttpURLConnection connection, int status) throws IOException {
        if (status >= 200 && status < 400) {
            try (var input = connection.getInputStream()) {
                input.transferTo(OutputStream.nullOutputStream());
            }
        } else if (connection.getErrorStream() != null) {
            try (var input = connection.getErrorStream()) {
                input.transferTo(OutputStream.nullOutputStream());
            }
        }
    }
}
