package com.serenity.forum.moderation;

import java.time.Instant;
import java.util.List;

/**
 * Everything the sanctioned member needs on the sanction screen: the active
 * ban (with remaining time), the state of their appeal and the profiles they
 * are isolated from.
 */
public record SanctionViewDto(boolean banned, String reason, String issuedByUsername, Instant createdAt,
        Instant expiresAt, long remainingSeconds, AppealDto appeal, List<String> isolatedFrom, Long banId) {

    /**
     * Convenience factory for members without an active sanction.
     */
    public static SanctionViewDto clean() {
        return new SanctionViewDto(false, null, null, null, null, 0, null, List.of(), null);
    }
}
