package com.serenity.forum.search;

import com.serenity.forum.common.BadRequestException;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;

/**
 * Optional narrowing of a keyword search, the classic "advanced search"
 * row of XenForo and Discourse: one forum, a time window, titles only and
 * an ordering. Parsed once from the query string; every field has a
 * neutral value so the plain search is a filter set with nothing set. The
 * neutral order is relevance (ADR 0025): best match first, ties by latest
 * activity, so a one-word search still reads newest first.
 *
 * @param categorySlug forum the results must belong to, or null for all
 * @param categoryId   that forum resolved, once the controller looked it up
 * @param since        oldest activity admitted, or null for no window
 * @param window       the window as it was requested ("week"), for echoing
 * @param titlesOnly   when true only thread titles are searched: no
 *                     messages, no members
 * @param order        one of {@link #ORDERS}
 */
public record SearchFilters(String categorySlug, Long categoryId, Instant since, String window, boolean titlesOnly,
        String order) {

    /** The order when none is asked for. */
    public static final String DEFAULT_ORDER = "relevance";

    /** Orderings the search accepts: best match, newest activity, oldest activity, most replies. */
    public static final java.util.List<String> ORDERS = java.util.List.of(DEFAULT_ORDER, "newest", "oldest",
            "replies");

    /** Time windows, keyed as the query string spells them. */
    private static final java.util.Map<String, Duration> WINDOWS = java.util.Map.of(
            "day", Duration.ofDays(1),
            "week", Duration.ofDays(7),
            "month", Duration.ofDays(30),
            "year", Duration.ofDays(365));

    /** The plain search: everything, best match first. */
    public static final SearchFilters NONE = new SearchFilters(null, null, null, null, false, DEFAULT_ORDER);

    /**
     * Builds the filters from the raw query parameters, rejecting values
     * the search does not understand instead of silently ignoring them.
     */
    public static SearchFilters parse(String category, String since, String in, String order, Instant now) {
        String slug = category == null || category.isBlank() ? null : category.trim().toLowerCase(Locale.ROOT);
        Instant from = null;
        String window = null;
        if (since != null && !since.isBlank()) {
            window = since.trim().toLowerCase(Locale.ROOT);
            Duration duration = WINDOWS.get(window);
            if (duration == null) {
                throw new BadRequestException("El periodo debe ser day, week, month o year.");
            }
            from = now.minus(duration);
        }
        boolean titlesOnly = false;
        if (in != null && !in.isBlank()) {
            switch (in.trim().toLowerCase(Locale.ROOT)) {
                case "titles" -> titlesOnly = true;
                case "all" -> titlesOnly = false;
                default -> throw new BadRequestException("El ámbito debe ser all o titles.");
            }
        }
        String ordering = order == null || order.isBlank() ? DEFAULT_ORDER : order.trim().toLowerCase(Locale.ROOT);
        if (!ORDERS.contains(ordering)) {
            throw new BadRequestException("El orden debe ser relevance, newest, oldest o replies.");
        }
        return new SearchFilters(slug, null, from, window, titlesOnly, ordering);
    }

    /** The same filters with the forum resolved to its identifier. */
    public SearchFilters withCategoryId(Long id) {
        return new SearchFilters(categorySlug, id, since, window, titlesOnly, order);
    }

    /** True when at least one narrowing is in force. */
    public boolean active() {
        return categorySlug != null || since != null || titlesOnly || !DEFAULT_ORDER.equals(order);
    }
}
