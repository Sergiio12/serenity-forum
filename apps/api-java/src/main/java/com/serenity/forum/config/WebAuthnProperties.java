package com.serenity.forum.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.net.URI;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

/**
 * Where the passkeys of this forum are valid (ADR 0043). The relying party id
 * is the registrable domain the browser binds every credential to, and the
 * origins are the exact {@code scheme://host[:port]} values a sign-in may come
 * from: a passkey created here cannot be exercised from any other page, which
 * is what makes it phishing-proof.
 *
 * <p>Both default to the public URL of the web client
 * ({@code serenity.public-base-url}); an installation behind another name sets
 * {@code SERENITY_WEBAUTHN_RP_ID} and {@code SERENITY_WEBAUTHN_ORIGINS}
 * (comma separated). On {@code localhost} any port is accepted, because the
 * dev-server and the audit tools pick theirs.
 */
@ConfigurationProperties(prefix = "serenity.webauthn")
public record WebAuthnProperties(String rpId, List<String> origins, String publicBaseUrl) {

    public WebAuthnProperties {
        URI base = URI.create(publicBaseUrl == null || publicBaseUrl.isBlank() ? "http://localhost:4200"
                : publicBaseUrl.trim());
        rpId = rpId == null || rpId.isBlank() ? base.getHost() : rpId.trim().toLowerCase();
        Set<String> cleaned = new TreeSet<>();
        if (origins != null) {
            origins.stream().filter(origin -> origin != null && !origin.isBlank())
                    .map(origin -> stripPath(origin.trim())).forEach(cleaned::add);
        }
        if (cleaned.isEmpty()) {
            cleaned.add(stripPath(base.toString()));
        }
        origins = List.copyOf(cleaned);
        for (String origin : origins) {
            String host = URI.create(origin).getHost().toLowerCase();
            if (!host.equals(rpId) && !host.endsWith("." + rpId)) {
                throw new IllegalStateException("serenity.webauthn: el origen " + origin
                        + " no pertenece al dominio rp-id «" + rpId + "»; el navegador rechazaría la llave");
            }
        }
    }

    /** Whether a sign-in from {@code origin} (as the browser wrote it in clientData) is acceptable. */
    public boolean allowsOrigin(String origin) {
        if (origin == null || origin.isBlank()) {
            return false;
        }
        String candidate = stripPath(origin.trim());
        if (origins.contains(candidate)) {
            return true;
        }
        // The dev-server and the audit tools pick their own port on localhost.
        URI uri;
        try {
            uri = URI.create(candidate);
        } catch (IllegalArgumentException e) {
            return false;
        }
        return "localhost".equals(rpId) && "localhost".equals(uri.getHost()) && "http".equals(uri.getScheme());
    }

    private static String stripPath(String origin) {
        URI uri = URI.create(origin);
        if (uri.getScheme() == null || uri.getHost() == null) {
            throw new IllegalStateException("serenity.webauthn.origins: origen sin esquema u host: " + origin);
        }
        return uri.getPort() < 0 ? uri.getScheme() + "://" + uri.getHost()
                : uri.getScheme() + "://" + uri.getHost() + ":" + uri.getPort();
    }
}
