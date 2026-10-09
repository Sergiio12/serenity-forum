package com.serenity.forum.safety;

import java.time.Instant;

/**
 * One lexicon entry as the administration console sees it, with how it has
 * been doing: how many signals named it and how many of those a person closed
 * as a false positive. Both count the signals still kept (the retention
 * window), so a term that used to misfire recovers once its signals expire.
 */
public record SafetyTermDto(long id, String pattern, SafetySeverity severity, boolean enabled, Instant createdAt,
        long signals, long falsePositives) {
}
