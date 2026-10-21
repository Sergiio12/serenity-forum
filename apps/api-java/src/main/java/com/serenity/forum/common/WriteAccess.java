package com.serenity.forum.common;

import com.serenity.forum.user.ForumUser;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * Validates that a member is allowed to write content (not suspended, not silenced).
 *
 * <p>The two sanctions are different lanes and stay different: silence stops
 * publishing —threads, messages, the wall, conversations— and suspension closes
 * every write of the account, which {@link com.serenity.forum.security.SanctionWriteInterceptor}
 * enforces for the whole API instead of service by service.</p>
 */
public final class WriteAccess {

    /** The community's clock: the deadline a member reads is the one they live by. */
    private static final ZoneId ZONE = ZoneId.of("Europe/Madrid");

    /**
     * Month names spelled out instead of asking the runtime for a localized
     * formatter: a slim JVM ships without locale data —the one that builds this
     * project knows five locales, and Spanish is not among them— and the
     * deadline would come out as "2026 Sep 20" inside a Spanish sentence. The
     * interface does the same with its own month table.
     */
    private static final String[] MONTHS = {"enero", "febrero", "marzo", "abril", "mayo", "junio",
            "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"};

    private WriteAccess() {
        // Utility class, not meant to be instantiated.
    }

    /**
     * Rejects suspended or silenced members before they create any content.
     */
    public static void requireWritable(ForumUser user) {
        requireWritable(user, Instant.now());
    }

    /**
     * The same check against a given instant. The wording of the deadline is
     * fixed text and its expiry is a comparison with the clock; pinning the
     * clock here is what lets both be tested on any day of any year.
     */
    public static void requireWritable(ForumUser user, Instant now) {
        requireNotSuspended(user);
        if (user.isMuted(now)) {
            throw new ForbiddenException("Estás en silencio hasta el {0}. Motivo: {1}",
                    deadline(user.getMutedUntil()), user.getMutedReason());
        }
    }

    /**
     * Rejects a suspended member from any write at all, not only from
     * publishing: a suspension closes the account, and the member keeps the
     * reads plus the channel to appeal it.
     */
    public static void requireNotSuspended(ForumUser user) {
        if (user.isBanned()) {
            throw new ForbiddenException("Tu cuenta está suspendida. Motivo: {0}", user.getBanReason());
        }
    }

    /** "20 de septiembre de 2026", in the community's zone, on any runtime. */
    private static String deadline(Instant until) {
        ZonedDateTime when = until.atZone(ZONE);
        return when.getDayOfMonth() + " de " + MONTHS[when.getMonthValue() - 1] + " de " + when.getYear();
    }
}
