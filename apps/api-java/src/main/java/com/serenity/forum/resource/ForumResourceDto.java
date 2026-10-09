package com.serenity.forum.resource;

import com.serenity.forum.user.MemberCardDto;
import java.time.Instant;

/** Public resource page returned by the forum wiki API. */
public record ForumResourceDto(
        String publicKey,
        String categorySlug,
        String categoryName,
        String title,
        String summary,
        String body,
        String externalUrl,
        MemberCardDto author,
        Instant createdAt,
        Instant updatedAt) {
}
