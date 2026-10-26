package com.serenity.forum.auth;

import java.time.Instant;

/** A registered passkey as its owner sees it: never the key itself. */
public record PasskeyDto(Long id, String label, Instant createdAt, Instant lastUsedAt, boolean userVerified,
        String transports) {

    static PasskeyDto of(PasskeyCredential credential) {
        return new PasskeyDto(credential.getId(), credential.getLabel(), credential.getCreatedAt(),
                credential.getLastUsedAt(), credential.isUserVerified(), credential.getTransports());
    }
}
