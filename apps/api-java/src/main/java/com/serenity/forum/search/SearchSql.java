package com.serenity.forum.search;

import java.util.Locale;

/**
 * The few statements of the search index that differ between H2 and
 * PostgreSQL: the upserts. Everything else the index runs is plain SQL
 * both engines read the same way. Chosen once from the JDBC product name.
 */
enum SearchSql {

    H2 {
        @Override
        String upsertThreadTerm() {
            return "MERGE INTO search_thread_terms (thread_id, term, source, weight) KEY (thread_id, term, source) "
                    + "VALUES (?, ?, ?, ?)";
        }

        @Override
        String upsertPostTerm() {
            return "MERGE INTO search_post_terms (post_id, term, weight) KEY (post_id, term) VALUES (?, ?, ?)";
        }

        @Override
        String upsertCategoryTerm() {
            return "MERGE INTO search_thread_terms (thread_id, term, source, weight) KEY (thread_id, term, source) "
                    + "SELECT id, ?, " + SOURCE_CATEGORY + ", " + SearchAnalyzer.FIELD_WEIGHT
                    + " FROM forum_threads WHERE category_id = ?";
        }

        @Override
        String upsertState() {
            return "MERGE INTO search_index_state (id, analyzer_version, rebuilt_at, thread_count, post_count) "
                    + "KEY (id) VALUES (1, ?, ?, ?, ?)";
        }
    },

    POSTGRESQL {
        @Override
        String upsertThreadTerm() {
            return "INSERT INTO search_thread_terms (thread_id, term, source, weight) VALUES (?, ?, ?, ?) "
                    + "ON CONFLICT (thread_id, term, source) DO UPDATE SET weight = EXCLUDED.weight";
        }

        @Override
        String upsertPostTerm() {
            return "INSERT INTO search_post_terms (post_id, term, weight) VALUES (?, ?, ?) "
                    + "ON CONFLICT (post_id, term) DO UPDATE SET weight = EXCLUDED.weight";
        }

        @Override
        String upsertCategoryTerm() {
            return "INSERT INTO search_thread_terms (thread_id, term, source, weight) "
                    + "SELECT id, ?, " + SOURCE_CATEGORY + ", " + SearchAnalyzer.FIELD_WEIGHT
                    + " FROM forum_threads WHERE category_id = ? "
                    + "ON CONFLICT (thread_id, term, source) DO UPDATE SET weight = EXCLUDED.weight";
        }

        @Override
        String upsertState() {
            return "INSERT INTO search_index_state (id, analyzer_version, rebuilt_at, thread_count, post_count) "
                    + "VALUES (1, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET "
                    + "analyzer_version = EXCLUDED.analyzer_version, rebuilt_at = EXCLUDED.rebuilt_at, "
                    + "thread_count = EXCLUDED.thread_count, post_count = EXCLUDED.post_count";
        }
    };

    /** Where a thread term came from; lets one source be redone in bulk without touching the others. */
    static final int SOURCE_TITLE = 1;
    static final int SOURCE_TAG = 2;
    static final int SOURCE_CATEGORY = 3;

    abstract String upsertThreadTerm();

    abstract String upsertPostTerm();

    abstract String upsertCategoryTerm();

    abstract String upsertState();

    /** H2 unless the driver says PostgreSQL; any other engine is outside the supported pair (ADR 0020). */
    static SearchSql forProduct(String productName) {
        String name = productName == null ? "" : productName.toLowerCase(Locale.ROOT);
        if (name.contains("postgres")) {
            return POSTGRESQL;
        }
        if (name.contains("h2")) {
            return H2;
        }
        throw new IllegalStateException("Motor de base de datos sin soporte para el índice de búsqueda: "
                + productName);
    }
}
