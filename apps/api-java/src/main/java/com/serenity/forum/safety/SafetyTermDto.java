package com.serenity.forum.safety;

import java.time.Instant;

/**
 * One lexicon entry as the administration console sees it.
 */
public record SafetyTermDto(long id, String pattern, SafetySeverity severity, boolean enabled, Instant createdAt) {
}
