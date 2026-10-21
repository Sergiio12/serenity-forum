package com.serenity.forum.search;

import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Writes the inverted index (ADR 0025): reads the documents straight from
 * their tables, runs them through {@link SearchAnalyzer} and replaces their
 * rows. It takes the {@link JdbcTemplate} as an argument because it serves two
 * callers on two connections: the Hibernate listener, right before a member's
 * own transaction commits, and the rebuilder, in batches of its own. Every
 * method is a no-op for an empty list and works in slices of
 * {@link #SLICE} ids so the IN lists stay short on both engines.
 */
public final class SearchIndexWriter {

    /** Ids per statement; also the batch size of the rebuilder. */
    static final int SLICE = 200;

    private static final String THREAD_DOCUMENTS = "SELECT t.id, t.title, c.name, g.title, g.slug, a.slug "
            + "FROM forum_threads t JOIN categories c ON c.id = t.category_id "
            + "LEFT JOIN thread_tags tt ON tt.thread_id = t.id LEFT JOIN tags g ON g.id = tt.tag_id "
            + "LEFT JOIN tag_aliases a ON a.tag_id = g.id WHERE t.id IN (%s)";

    private static final String POST_DOCUMENTS = "SELECT p.id, p.content FROM posts p WHERE p.id IN (%s)";

    private final SearchSql sql;

    public SearchIndexWriter(SearchSql sql) {
        this.sql = sql;
    }

    SearchSql dialect() {
        return sql;
    }

    /** Replaces the rows of these threads: title, forum name, tags and their aliases. */
    public void indexThreads(JdbcTemplate jdbc, Collection<Long> threadIds) {
        for (List<Long> slice : slices(threadIds)) {
            Map<Long, Map<TermKey, Integer>> documents = threadDocuments(jdbc, slice);
            jdbc.update("DELETE FROM search_thread_terms WHERE thread_id IN (" + marks(slice.size()) + ")",
                    slice.toArray());
            List<Object[]> rows = new ArrayList<>();
            documents.forEach((threadId, terms) -> terms.forEach((key, weight) ->
                    rows.add(new Object[] {threadId, key.term(), key.source(), weight})));
            if (!rows.isEmpty()) {
                jdbc.batchUpdate(sql.upsertThreadTerm(), rows);
            }
        }
    }

    /** Replaces the rows of these messages: their text, each term weighted by its capped frequency. */
    public void indexPosts(JdbcTemplate jdbc, Collection<Long> postIds) {
        for (List<Long> slice : slices(postIds)) {
            List<Object[]> rows = new ArrayList<>();
            jdbc.query(String.format(POST_DOCUMENTS, marks(slice.size())), resultSet -> {
                long postId = resultSet.getLong(1);
                SearchAnalyzer.frequencies(resultSet.getString(2)).forEach((term, count) ->
                        rows.add(new Object[] {postId, term, Math.min(count, SearchAnalyzer.MAX_BODY_WEIGHT)}));
            }, slice.toArray());
            jdbc.update("DELETE FROM search_post_terms WHERE post_id IN (" + marks(slice.size()) + ")",
                    slice.toArray());
            if (!rows.isEmpty()) {
                jdbc.batchUpdate(sql.upsertPostTerm(), rows);
            }
        }
    }

    /** Re-indexes every thread wearing one of these tags (a rename, a new or dropped alias). */
    public void indexThreadsOfTags(JdbcTemplate jdbc, Collection<Long> tagIds) {
        for (List<Long> slice : slices(tagIds)) {
            List<Long> threadIds = jdbc.queryForList("SELECT DISTINCT thread_id FROM thread_tags WHERE tag_id IN ("
                    + marks(slice.size()) + ")", Long.class, slice.toArray());
            indexThreads(jdbc, threadIds);
        }
    }

    /**
     * A forum renamed: its name is one of the sources of every thread inside,
     * so that source is redone in bulk, in SQL, however many threads it holds.
     */
    public void indexCategoryName(JdbcTemplate jdbc, long categoryId) {
        List<String> names = jdbc.queryForList("SELECT name FROM categories WHERE id = ?", String.class, categoryId);
        jdbc.update("DELETE FROM search_thread_terms WHERE source = ? AND thread_id IN "
                + "(SELECT id FROM forum_threads WHERE category_id = ?)", SearchSql.SOURCE_CATEGORY, categoryId);
        if (names.isEmpty()) {
            return;
        }
        for (String term : SearchAnalyzer.frequencies(names.get(0)).keySet()) {
            jdbc.update(sql.upsertCategoryTerm(), term, categoryId);
        }
    }

    /** Records which analyzer built the index and how big it was, for the start-up check and the operator. */
    public void recordState(JdbcTemplate jdbc, Instant at, long threadCount, long postCount) {
        jdbc.update(sql.upsertState(), SearchAnalyzer.VERSION, java.sql.Timestamp.from(at), threadCount, postCount);
    }

    private Map<Long, Map<TermKey, Integer>> threadDocuments(JdbcTemplate jdbc, List<Long> slice) {
        Map<Long, Map<TermKey, Integer>> documents = new HashMap<>();
        jdbc.query(String.format(THREAD_DOCUMENTS, marks(slice.size())), resultSet -> {
            long threadId = resultSet.getLong(1);
            Map<TermKey, Integer> terms = documents.computeIfAbsent(threadId, id -> new LinkedHashMap<>());
            // The join repeats title and forum once per tag and alias; the map
            // collapses the repeats, so each source counts once.
            addField(terms, SearchSql.SOURCE_TITLE, resultSet.getString(2));
            addField(terms, SearchSql.SOURCE_CATEGORY, resultSet.getString(3));
            addField(terms, SearchSql.SOURCE_TAG, resultSet.getString(4));
            addField(terms, SearchSql.SOURCE_TAG, resultSet.getString(5));
            addField(terms, SearchSql.SOURCE_TAG, resultSet.getString(6));
        }, slice.toArray());
        return documents;
    }

    private static void addField(Map<TermKey, Integer> terms, int source, String text) {
        if (text == null) {
            return;
        }
        for (String term : SearchAnalyzer.frequencies(text).keySet()) {
            terms.put(new TermKey(term, source), SearchAnalyzer.FIELD_WEIGHT);
        }
    }

    private static List<List<Long>> slices(Collection<Long> ids) {
        List<Long> distinct = new ArrayList<>(new java.util.LinkedHashSet<>(ids));
        List<List<Long>> slices = new ArrayList<>();
        for (int from = 0; from < distinct.size(); from += SLICE) {
            slices.add(distinct.subList(from, Math.min(distinct.size(), from + SLICE)));
        }
        return slices;
    }

    private static String marks(int count) {
        return String.join(", ", java.util.Collections.nCopies(count, "?"));
    }

    /** One term of one thread and the field it came from. */
    private record TermKey(String term, int source) {
    }
}
