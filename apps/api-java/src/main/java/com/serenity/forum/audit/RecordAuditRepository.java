package com.serenity.forum.audit;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

/**
 * Reads the audit columns of a row, including the rows the application can no
 * longer load.
 *
 * <p>Native SQL on purpose: {@code @SQLRestriction} hides deleted content from every
 * JPA query and association, and these sections exist to show precisely that. Table
 * names and summary expressions come from {@link RecordEntity} —never from the
 * request—, and every filter travels as a bind parameter.</p>
 */
@Repository
public class RecordAuditRepository {

    /** Columns of the audit card, with the summary expression of the entity. */
    private static final String CARD =
            "r.id, %s as label, r.deleted, r.created_at, r.created_by, r.updated_at, r.updated_by, "
                    + "r.deleted_at, r.deleted_by";

    private static final RowMapper<Card> CARDS = (rs, index) -> new Card(
            rs.getLong("id"), rs.getString("label"), rs.getBoolean("deleted"),
            instant(rs, "created_at"), identifier(rs, "created_by"),
            instant(rs, "updated_at"), identifier(rs, "updated_by"),
            instant(rs, "deleted_at"), identifier(rs, "deleted_by"));

    private final JdbcTemplate jdbc;

    public RecordAuditRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Deleted rows of one entity, newest deletion first. Rows deleted before the
     * audit trail existed have no instant and sort last; a {@code since} filter
     * leaves them out, because their date is unknown rather than old.
     */
    public List<RecordAuditDto> deleted(RecordEntity entity, Long actorId, Instant since, int limit, long offset) {
        List<Object> args = new ArrayList<>();
        String filter = deletedFilter(actorId, since, args);
        args.add(limit);
        args.add(offset);
        String sql = "select " + card(entity) + " from " + entity.table() + " r" + filter
                + " order by r.deleted_at desc nulls last, r.id desc limit ? offset ?";
        return resolve(entity, jdbc.query(sql, CARDS, args.toArray()));
    }

    /** How many deleted rows match the same filters. */
    public long countDeleted(RecordEntity entity, Long actorId, Instant since) {
        List<Object> args = new ArrayList<>();
        String filter = deletedFilter(actorId, since, args);
        Long total = jdbc.queryForObject("select count(*) from " + entity.table() + " r" + filter,
                Long.class, args.toArray());
        return total == null ? 0L : total;
    }

    /** One row by identifier, deleted or not. */
    public Optional<RecordAuditDto> find(RecordEntity entity, long id) {
        String sql = "select " + card(entity) + " from " + entity.table() + " r where r.id = ?";
        return resolve(entity, jdbc.query(sql, CARDS, id)).stream().findFirst();
    }

    /**
     * Rows modified inside a window, whoever they belong to and whether they are
     * alive or not: deleting is a modification too, and the window is meant to
     * answer «what moved and who moved it».
     */
    public List<RecordAuditDto> changed(RecordEntity entity, Instant since, int limit) {
        StringBuilder filter = new StringBuilder(" where r.updated_at is not null");
        List<Object> args = new ArrayList<>();
        if (since != null) {
            filter.append(" and r.updated_at >= ?");
            args.add(Timestamp.from(since));
        }
        args.add(limit);
        String sql = "select " + card(entity) + " from " + entity.table() + " r" + filter
                + " order by r.updated_at desc, r.id desc limit ?";
        return resolve(entity, jdbc.query(sql, CARDS, args.toArray()));
    }

    /**
     * The revisions of one row, newest first, whether the board can still load it or
     * not. One query joins the history with its authors.
     */
    public List<RecordRevisionDto> history(RecordEntity entity, long id, int limit) {
        String sql = "select a.rev, a.revtype, r.revtimestamp, r.member_id, r.username from "
                + entity.table() + "_aud a join revinfo r on r.rev = a.rev where a.id = ?"
                + " order by a.rev desc limit ?";
        return jdbc.query(sql, (rs, index) -> new RecordRevisionDto(
                rs.getLong("rev"),
                RecordRevisionDto.typeOf(rs.getObject("revtype") == null ? null : rs.getInt("revtype")),
                Instant.ofEpochMilli(rs.getLong("revtimestamp")),
                identifier(rs, "member_id"),
                rs.getString("username")), id, limit);
    }

    private String card(RecordEntity entity) {
        return String.format(CARD, entity.summary());
    }

    private String deletedFilter(Long actorId, Instant since, List<Object> args) {
        StringBuilder filter = new StringBuilder(" where r.deleted = true");
        if (actorId != null) {
            filter.append(" and r.deleted_by = ?");
            args.add(actorId);
        }
        if (since != null) {
            filter.append(" and r.deleted_at >= ?");
            args.add(Timestamp.from(since));
        }
        return filter.toString();
    }

    /** Turns the identifiers of the three actor columns into usernames, one query. */
    private List<RecordAuditDto> resolve(RecordEntity entity, List<Card> cards) {
        Set<Long> identifiers = new TreeSet<>();
        for (Card card : cards) {
            addIfPresent(identifiers, card.createdBy());
            addIfPresent(identifiers, card.updatedBy());
            addIfPresent(identifiers, card.deletedBy());
        }
        Map<Long, String> usernames = usernames(identifiers);
        List<RecordAuditDto> rows = new ArrayList<>(cards.size());
        for (Card card : cards) {
            rows.add(new RecordAuditDto(entity.table(), card.id(), card.label(), card.deleted(),
                    card.createdAt(), usernames.get(card.createdBy()),
                    card.updatedAt(), usernames.get(card.updatedBy()),
                    card.deletedAt(), usernames.get(card.deletedBy())));
        }
        return rows;
    }

    private Map<Long, String> usernames(Set<Long> identifiers) {
        Map<Long, String> usernames = new HashMap<>();
        if (identifiers.isEmpty()) {
            return usernames;
        }
        List<Object> args = new ArrayList<>(identifiers);
        String sql = "select id, username from users where id in ("
                + String.join(", ", identifiers.stream().map(id -> "?").toList()) + ")";
        jdbc.query(sql, rs -> {
            usernames.put(rs.getLong("id"), rs.getString("username"));
        }, args.toArray());
        return usernames;
    }

    private static void addIfPresent(Set<Long> identifiers, Long identifier) {
        if (identifier != null) {
            identifiers.add(identifier);
        }
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }

    private static Long identifier(ResultSet rs, String column) throws SQLException {
        long value = rs.getLong(column);
        return rs.wasNull() ? null : value;
    }

    /** The seven audit columns of a row, before the actors are named. */
    private record Card(long id, String label, boolean deleted, Instant createdAt, Long createdBy,
            Instant updatedAt, Long updatedBy, Instant deletedAt, Long deletedBy) {
    }
}
