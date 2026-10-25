package com.serenity.forum.common;

/**
 * Turns what a person typed into a literal {@code LIKE} fragment. {@code %}
 * and {@code _} are wildcards to the database, so without this a filter of
 * {@code a_b} also matched {@code axb} and {@code %} listed everyone; and a
 * trailing backslash, the default escape character, is a hard error on
 * PostgreSQL. Queries that take the result declare {@code escape '!'}, a
 * character no username contains, so the behaviour does not depend on the
 * dialect's default.
 */
public final class LikePattern {

    /** The escape character every {@code LIKE} over user input declares. */
    public static final String ESCAPE = "!";

    private LikePattern() {
        // Static helpers only.
    }

    /** The term with {@code !}, {@code %} and {@code _} escaped, to be used inside {@code like … escape '!'}. */
    public static String literal(String term) {
        if (term == null || term.isEmpty()) {
            return "";
        }
        return term.replace(ESCAPE, ESCAPE + ESCAPE).replace("%", ESCAPE + "%").replace("_", ESCAPE + "_");
    }
}
