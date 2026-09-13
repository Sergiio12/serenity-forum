package com.serenity.forum.audit;

import java.time.Instant;

/**
 * One revision of a record: a version of the row, who wrote it and when.
 *
 * <p>The audit columns of a row remember only the last hand; the revisions remember
 * all of them (ADR 0006, decision 4). That is what makes a read-only panel
 * acceptable: nothing is restored from here, but nothing is lost either.</p>
 *
 * @param rev      revision number, growing with every transaction that touched audited content
 * @param type     what the revision did to this row: created, modified or deleted
 * @param at       instant of the revision
 * @param memberId identifier of the member behind it, or null for a system write
 * @param username name of that member as it was then, or {@code sistema}
 */
public record RecordRevisionDto(long rev, String type, Instant at, Long memberId, String username) {

    /** Envers stores the kind of revision as a number; the panel reads words. */
    static String typeOf(Integer revtype) {
        if (revtype == null) {
            return "DESCONOCIDO";
        }
        return switch (revtype) {
            case 0 -> "CREADO";
            case 1 -> "MODIFICADO";
            case 2 -> "BORRADO";
            default -> "DESCONOCIDO";
        };
    }
}
