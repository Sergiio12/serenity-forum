package com.serenity.forum.search;

import java.time.Instant;

/**
 * The outcome of one rebuild of the search index, for the operator.
 *
 * @param threads         threads indexed
 * @param posts           messages indexed
 * @param analyzerVersion version of the analyzer that built it
 * @param durationMillis  wall time of the rebuild
 * @param rebuiltAt       when it finished
 */
public record SearchReindexReportDto(long threads, long posts, int analyzerVersion, long durationMillis,
        Instant rebuiltAt) {
}
