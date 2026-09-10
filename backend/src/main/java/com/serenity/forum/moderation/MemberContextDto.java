package com.serenity.forum.moderation;

import java.time.Instant;

/**
 * Staff-only dossier of one member: everything a moderator needs to judge a
 * complaint at a glance, without walking five tabs of the console.
 *
 * @param username           the member
 * @param role               current role
 * @param staff              whether the member belongs to the forum team
 * @param joinedAt           account creation date
 * @param warningPoints      escalation points accumulated through warnings
 * @param warningCount       formal warnings received
 * @param noteCount          private staff notes written about them
 * @param contentReports     times their content has been reported, any status
 * @param openContentReports of those, how many are still awaiting review
 * @param reportsFiled       complaints they have filed against others
 * @param banned             whether an unlifted, unexpired suspension is in force
 * @param bannedUntil        end of that suspension, or {@code null} when permanent
 * @param muted              whether they are currently silenced
 * @param mutedUntil         end of the silence, if any
 * @param isolationCount     isolation pairs they take part in, on either side
 */
public record MemberContextDto(String username, String role, boolean staff, Instant joinedAt,
        long warningPoints, long warningCount, long noteCount,
        long contentReports, long openContentReports, long reportsFiled,
        boolean banned, Instant bannedUntil, boolean muted, Instant mutedUntil, long isolationCount) {
}
