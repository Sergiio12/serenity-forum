package com.serenity.forum.search;

import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Reads the inverted index (ADR 0025): which threads or messages carry every
 * term of the query, ranked. The last term also matches as a prefix when it
 * has three letters or more, so a search typed halfway («respir») already
 * finds «respiración». Visibility and the filters are resolved by joining
 * the source tables, never from the index, and the total comes from a window
 * count in the same statement, so one round trip answers page and count.
 * The caller then loads the entities by id; the index never leaves this class.
 */
@Component
public class SearchIndexQuery {

    /** Shortest last term that also matches by prefix. */
    static final int PREFIX_MIN_LENGTH = 3;

    private final EntityManager entityManager;
    private final SearchMetrics metrics;

    public SearchIndexQuery(EntityManager entityManager, SearchMetrics metrics) {
        this.entityManager = entityManager;
        this.metrics = metrics;
    }

    /**
     * Narrowing of one search.
     *
     * @param categoryId forum the results must belong to, or null
     * @param since      oldest activity admitted (last message for threads, writing time for messages), or null
     * @param authorId   member whose content alone is searched, or null
     * @param order      one of {@link SearchFilters#ORDERS}
     * @param limit      rows wanted
     */
    public record Scope(Long categoryId, Instant since, Long authorId, String order, int limit) {
    }

    /**
     * Ranked ids and the exact total.
     *
     * @param ids   the page, best first
     * @param total how many documents match in all
     */
    public record Hits(List<Long> ids, long total) {
        static final Hits NONE = new Hits(List.of(), 0);
    }

    /** Visible threads out of the quarantine carrying every term in title, tags or forum name. */
    public Hits threads(List<String> terms, Scope scope) {
        if (terms.isEmpty()) {
            return Hits.NONE;
        }
        StringBuilder sql = new StringBuilder("SELECT x.doc_id, x.score, COUNT(*) OVER () AS total FROM (")
                .append("SELECT s.thread_id AS doc_id, SUM(s.weight) AS score FROM search_thread_terms s ")
                .append("JOIN forum_threads t ON t.id = s.thread_id WHERE ").append(termPredicate(terms))
                .append(" AND t.deleted = FALSE AND t.awaiting_review = FALSE");
        appendScope(sql, scope, "t.category_id", "t.last_post_at", "t.author_id");
        sql.append(" GROUP BY s.thread_id").append(havingEveryTerm(terms))
                .append(") x JOIN forum_threads t ON t.id = x.doc_id ORDER BY ");
        String order = switch (scope.order()) {
            case "newest" -> "t.last_post_at DESC";
            case "oldest" -> "t.last_post_at ASC";
            case "replies" -> "t.reply_count DESC, t.last_post_at DESC";
            default -> "x.score DESC, t.last_post_at DESC";
        };
        sql.append(order).append(", t.id DESC");
        return run(sql.toString(), terms, scope);
    }

    /** Visible messages out of the quarantine, in visible threads, carrying every term. */
    public Hits posts(List<String> terms, Scope scope) {
        if (terms.isEmpty()) {
            return Hits.NONE;
        }
        StringBuilder sql = new StringBuilder("SELECT x.doc_id, x.score, COUNT(*) OVER () AS total FROM (")
                .append("SELECT s.post_id AS doc_id, SUM(s.weight) AS score FROM search_post_terms s ")
                .append("JOIN posts p ON p.id = s.post_id JOIN forum_threads t ON t.id = p.thread_id WHERE ")
                .append(termPredicate(terms))
                // A thread awaiting review holds only its quarantined opening (replies
                // are refused until the verdict), so the thread flag is redundant today;
                // it stays so that a future path cannot surface a message of a thread
                // the community is not meant to see yet.
                .append(" AND p.deleted = FALSE AND p.quarantined = FALSE AND t.deleted = FALSE")
                .append(" AND t.awaiting_review = FALSE");
        appendScope(sql, scope, "t.category_id", "p.created_at", "p.author_id");
        sql.append(" GROUP BY s.post_id").append(havingEveryTerm(terms))
                .append(") x JOIN posts p ON p.id = x.doc_id ORDER BY ");
        // Messages have no reply count: "replies" falls back to newest, as before the index.
        String order = switch (scope.order()) {
            case "newest", "replies" -> "p.created_at DESC";
            case "oldest" -> "p.created_at ASC";
            default -> "x.score DESC, p.created_at DESC";
        };
        sql.append(order).append(", p.id DESC");
        return run(sql.toString(), terms, scope);
    }

    /** One lookup of the index, timed for the metrics (a full search is two: threads and messages). */
    private Hits run(String sql, List<String> terms, Scope scope) {
        long started = System.nanoTime();
        try {
            return lookup(sql, terms, scope);
        } finally {
            metrics.recordQuery(System.nanoTime() - started);
        }
    }

    private Hits lookup(String sql, List<String> terms, Scope scope) {
        Query query = entityManager.createNativeQuery(sql);
        for (int i = 0; i < terms.size(); i++) {
            query.setParameter("q" + i, terms.get(i));
        }
        if (hasPrefix(terms)) {
            query.setParameter("prefix", terms.get(terms.size() - 1) + "%");
        }
        if (scope.categoryId() != null) {
            query.setParameter("categoryId", scope.categoryId());
        }
        if (scope.since() != null) {
            query.setParameter("since", scope.since());
        }
        if (scope.authorId() != null) {
            query.setParameter("authorId", scope.authorId());
        }
        query.setMaxResults(scope.limit());
        @SuppressWarnings("unchecked")
        List<Object[]> rows = query.getResultList();
        if (rows.isEmpty()) {
            return Hits.NONE;
        }
        List<Long> ids = new ArrayList<>(rows.size());
        rows.forEach(row -> ids.add(((Number) row[0]).longValue()));
        return new Hits(ids, ((Number) rows.get(0)[2]).longValue());
    }

    private static void appendScope(StringBuilder sql, Scope scope, String categoryColumn, String sinceColumn,
            String authorColumn) {
        if (scope.categoryId() != null) {
            sql.append(" AND ").append(categoryColumn).append(" = :categoryId");
        }
        if (scope.since() != null) {
            sql.append(" AND ").append(sinceColumn).append(" >= :since");
        }
        if (scope.authorId() != null) {
            sql.append(" AND ").append(authorColumn).append(" = :authorId");
        }
    }

    /** Rows of any of the terms; the last one also by prefix when long enough. */
    private static String termPredicate(List<String> terms) {
        List<String> parts = new ArrayList<>();
        for (int i = 0; i < terms.size(); i++) {
            parts.add(matches(terms, i));
        }
        return "(" + String.join(" OR ", parts) + ")";
    }

    /** With several terms, keep the documents that have a row for each of them. */
    private static String havingEveryTerm(List<String> terms) {
        if (terms.size() < 2) {
            return "";
        }
        StringBuilder having = new StringBuilder(" HAVING COUNT(DISTINCT CASE");
        for (int i = 0; i < terms.size(); i++) {
            having.append(" WHEN ").append(matches(terms, i)).append(" THEN ").append(i);
        }
        return having.append(" END) = ").append(terms.size()).toString();
    }

    private static String matches(List<String> terms, int index) {
        boolean last = index == terms.size() - 1;
        return last && hasPrefix(terms) ? "(s.term = :q" + index + " OR s.term LIKE :prefix)" : "s.term = :q" + index;
    }

    private static boolean hasPrefix(List<String> terms) {
        return terms.get(terms.size() - 1).length() >= PREFIX_MIN_LENGTH;
    }
}
