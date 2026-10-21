package com.serenity.forum.search;

import org.springframework.stereotype.Component;

import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.LongAccumulator;

/**
 * Lifetime counters of the search index for {@code GET /api/metrics}: how
 * often it is asked and how long it takes, and what the last full rebuild
 * did. In-process numbers only, so a scrape never touches the database; they
 * start at zero with the process, like every other family of the exposition.
 */
@Component
public class SearchMetrics {

    private final AtomicLong queries = new AtomicLong();
    private final AtomicLong queryNanos = new AtomicLong();
    private final LongAccumulator slowestQueryNanos = new LongAccumulator(Math::max, 0);
    private final AtomicLong rebuilds = new AtomicLong();
    private volatile SearchReindexReportDto lastRebuild;

    /** One search served (full page or live dropdown) and what it cost. */
    public void recordQuery(long durationNanos) {
        queries.incrementAndGet();
        queryNanos.addAndGet(durationNanos);
        slowestQueryNanos.accumulate(durationNanos);
    }

    /** A full rebuild finished. */
    public void recordRebuild(SearchReindexReportDto report) {
        rebuilds.incrementAndGet();
        lastRebuild = report;
    }

    public long queries() {
        return queries.get();
    }

    public long queryNanos() {
        return queryNanos.get();
    }

    public long slowestQueryNanos() {
        return slowestQueryNanos.get();
    }

    public long rebuilds() {
        return rebuilds.get();
    }

    /** The last full rebuild of this process, or null when none has run yet. */
    public SearchReindexReportDto lastRebuild() {
        return lastRebuild;
    }
}
