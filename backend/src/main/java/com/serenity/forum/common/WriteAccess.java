package com.serenity.forum.common;

import com.serenity.forum.user.ForumUser;

import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;

/**
 * Validates that a member is allowed to write content (not suspended, not silenced).
 */
public final class WriteAccess {

    private static final DateTimeFormatter DATE_FORMAT =
            DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withZone(ZoneId.of("Europe/Madrid"));

    private WriteAccess() {
        // Utility class, not meant to be instantiated.
    }

    /**
     * Rejects suspended or silenced members before they create any content.
     */
    public static void requireWritable(ForumUser user) {
        if (user.isBanned()) {
            throw new ForbiddenException("Tu cuenta está suspendida. Motivo: " + user.getBanReason());
        }
        if (user.isMuted()) {
            throw new ForbiddenException("Estás en silencio hasta el "
                    + DATE_FORMAT.format(user.getMutedUntil()) + ". Motivo: " + user.getMutedReason());
        }
    }
}
