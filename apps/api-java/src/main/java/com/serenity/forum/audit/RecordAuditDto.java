package com.serenity.forum.audit;

import java.time.Instant;

/**
 * The audit card of one row: who created it, who touched it last, and —when it is
 * gone— who deleted it and when.
 *
 * <p>The three actor columns are usernames, resolved in one query per page. A
 * {@code null} actor reads as «the system»: the demonstration seed, a maintenance
 * task or a backfill, none of which has a member behind it. Rows deleted before the
 * audit trail existed keep {@code deletedAt} null on purpose —the migration does not
 * invent dates—.</p>
 *
 * @param entity    table name, the public identifier of the record kind
 * @param id        identifier of the row
 * @param label     short readable summary, with sensitive columns left out
 * @param deleted   whether the row is hidden from the application
 * @param createdAt when the row was created
 * @param createdBy username of whoever created it, or null for a system write
 * @param updatedAt when it was last modified, or null if it never was
 * @param updatedBy username of whoever last modified it, or null
 * @param deletedAt when it was deleted, or null while it is alive
 * @param deletedBy username of whoever deleted it, or null
 */
public record RecordAuditDto(
        String entity,
        long id,
        String label,
        boolean deleted,
        Instant createdAt,
        String createdBy,
        Instant updatedAt,
        String updatedBy,
        Instant deletedAt,
        String deletedBy) {
}
