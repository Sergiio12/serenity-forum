package com.serenity.forum.search;

import com.serenity.forum.common.ConflictException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Rebuilds the whole search index from the source tables (ADR 0025), in
 * batches of {@link SearchIndexWriter#SLICE} documents, each batch in its own
 * short transaction so the forum keeps answering while it runs. It runs on
 * its own at start-up when the index was built by another analyzer version
 * —or never built, as on the first boot after the migration— and on demand
 * for the operator. A rebuild replaces documents in place, so a search
 * during it sees the old rows of what is not yet redone rather than nothing.
 */
@Component
public class SearchIndexRebuilder {

    private static final Logger log = LoggerFactory.getLogger(SearchIndexRebuilder.class);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;
    private final SearchIndexWriter writer;
    private final SearchMetrics metrics;
    private final AtomicBoolean running = new AtomicBoolean(false);

    public SearchIndexRebuilder(JdbcTemplate jdbc, PlatformTransactionManager transactionManager,
            SearchIndexWriter writer, SearchMetrics metrics) {
        this.jdbc = jdbc;
        this.transactions = new TransactionTemplate(transactionManager);
        this.writer = writer;
        this.metrics = metrics;
    }

    /** After the seed: build what is missing or was built by an older analyzer. */
    @EventListener(ApplicationReadyEvent.class)
    public void rebuildIfStale() {
        List<Integer> versions = jdbc.queryForList("SELECT analyzer_version FROM search_index_state WHERE id = 1",
                Integer.class);
        if (versions.size() == 1 && versions.get(0) == SearchAnalyzer.VERSION) {
            return;
        }
        log.info("Índice de búsqueda ausente o de otra versión ({}): reconstruyendo",
                versions.isEmpty() ? "ninguna" : versions.get(0));
        SearchReindexReportDto report = rebuild();
        log.info("Índice de búsqueda reconstruido: {} hilos y {} mensajes en {} ms", report.threads(),
                report.posts(), report.durationMillis());
    }

    /** True while a rebuild is in progress, for the operator's screen. */
    public boolean isRunning() {
        return running.get();
    }

    /** The full rebuild. One at a time: a second caller gets 409 instead of a race. */
    public SearchReindexReportDto rebuild() {
        if (!running.compareAndSet(false, true)) {
            throw new ConflictException("Ya hay una reconstrucción del índice en marcha.");
        }
        try {
            Instant started = Instant.now();
            long threads = sweep("forum_threads", ids -> writer.indexThreads(jdbc, ids));
            long posts = sweep("posts", ids -> writer.indexPosts(jdbc, ids));
            Instant finished = Instant.now();
            transactions.executeWithoutResult(status -> writer.recordState(jdbc, finished, threads, posts));
            SearchReindexReportDto report = new SearchReindexReportDto(threads, posts, SearchAnalyzer.VERSION,
                    Duration.between(started, finished).toMillis(), finished);
            metrics.recordRebuild(report);
            return report;
        } finally {
            running.set(false);
        }
    }

    /** Walks a table by ascending id, one short transaction per slice. */
    private long sweep(String table, java.util.function.Consumer<List<Long>> index) {
        long count = 0;
        long lastId = 0;
        while (true) {
            final long from = lastId;
            List<Long> ids = jdbc.queryForList("SELECT id FROM " + table + " WHERE id > ? ORDER BY id "
                    + "FETCH FIRST " + SearchIndexWriter.SLICE + " ROWS ONLY", Long.class, from);
            if (ids.isEmpty()) {
                return count;
            }
            transactions.executeWithoutResult(status -> index.accept(ids));
            count += ids.size();
            lastId = ids.get(ids.size() - 1);
        }
    }
}
