package com.serenity.forum.access;

import java.time.Instant;

/**
 * Administration view of one invite code.
 */
public record InviteDto(Long id, String code, String note, String createdBy, Instant createdAt,
        Instant expiresAt, String usedBy, Instant usedAt, boolean revoked) {
}
