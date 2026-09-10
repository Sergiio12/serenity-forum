package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * The reported message or wall post, flattened so the moderation queue can
 * show it inline: the moderator reads the content without leaving the queue.
 *
 * @param authorUsername who wrote the reported content
 * @param excerpt        first characters of the content, whitespace collapsed
 * @param createdAt      when the reported content was published
 * @param sensitive      the original is hidden behind a sensitive-content notice
 */
public record ReportedContentDto(String authorUsername, String excerpt, Instant createdAt, boolean sensitive) {
}
