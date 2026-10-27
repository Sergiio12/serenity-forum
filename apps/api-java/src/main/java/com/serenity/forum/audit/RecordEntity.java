package com.serenity.forum.audit;

import java.util.Arrays;
import java.util.Optional;

/**
 * The tables the administration can inspect through the record audit sections.
 *
 * <p>The list is the whole point of this type: the sections read native SQL over
 * rows the application can no longer load, so the table name and the summary
 * expression come from here and never from the request. A parameter that does not
 * match one of these values is rejected before it reaches a query.</p>
 *
 * <p>The summaries leave sensitive columns out by construction: no address, no
 * credential, no second factor, no body of a private conversation and no text of a
 * notification. Content is cut short —enough to recognise a row without turning
 * the panel into a reader—.</p>
 */
public enum RecordEntity {

    /** Messages published in a thread. */
    POSTS("posts", "Mensajes", Sql.AUTHOR + " || ' — ' || " + Sql.cut("r.content")),

    /** Threads, including the ones the team hid with all their messages. */
    THREADS("forum_threads", "Hilos", Sql.AUTHOR + " || ' — ' || coalesce(r.title, '')"),

    /** Posts on a member wall. */
    PROFILE_POSTS("profile_posts", "Publicaciones de muro", Sql.AUTHOR + " || ' — ' || " + Sql.cut("r.body")),

    /** Replies to a post on a member wall. */
    PROFILE_POST_COMMENTS("profile_post_comments", "Comentarios de muro",
            Sql.AUTHOR + " || ' — ' || " + Sql.cut("r.body")),

    /**
     * Messages of a private conversation. The body stays out of the summary on
     * purpose: the panel answers who deleted what and when, and reading somebody
     * else's private messages is not part of that.
     */
    CONVERSATION_MESSAGES("conversation_messages", "Mensajes privados", Sql.AUTHOR + " || ' — mensaje privado'"),

    /**
     * Notifications a member discarded. Only their kind and the public title
     * they point at; the title of a private conversation (stored in the same
     * column for {@code MESSAGE} rows) is not public and stays out (S-105).
     */
    NOTIFICATIONS("notifications", "Notificaciones", "coalesce(r.type, '') || case when r.type = 'MESSAGE' "
            + "then ' — conversación privada' else ' — ' || coalesce(r.thread_title, '') end"),

    /** Automoderation rules the team took out of the screening. */
    WORD_FILTERS("word_filters", "Filtros de palabras", "coalesce(r.pattern, '')"),

    /** Private notes the team wrote about a member. */
    MEMBER_NOTES("member_notes", "Notas del equipo", Sql.AUTHOR + " || ' — ' || " + Sql.cut("r.note")),

    /** Accounts that left the board. Only the public name is summarised. */
    USERS("users", "Cuentas", "coalesce(r.username, '')");

    private final String table;
    private final String title;
    private final String summary;

    RecordEntity(String table, String title, String summary) {
        this.table = table;
        this.title = title;
        this.summary = summary;
    }

    /** Name of the table, which is also the public identifier of the entity. */
    public String table() {
        return table;
    }

    /** Human name, for the selector of the panel. */
    public String title() {
        return title;
    }

    /** SQL expression that summarises a row aliased as {@code r}. */
    public String summary() {
        return summary;
    }

    /** Looks an entity up by the table name the API exposes. */
    public static Optional<RecordEntity> of(String table) {
        return Arrays.stream(values()).filter(candidate -> candidate.table.equals(table)).findFirst();
    }

    /**
     * Fragments of the summary expressions. They live in a nested type because the
     * constants of an enum are built before its own static members exist.
     */
    private static final class Sql {

        /** Characters of content kept in a summary. */
        private static final int LENGTH = 140;

        /** Author of the row, or a mark when that member no longer exists. */
        private static final String AUTHOR =
                "coalesce((select u.username from users u where u.id = r.author_id), '(sin autor)')";

        private Sql() {
            // Holder of SQL fragments.
        }

        private static String cut(String column) {
            return "coalesce(substr(" + column + ", 1, " + LENGTH + "), '')";
        }
    }
}
