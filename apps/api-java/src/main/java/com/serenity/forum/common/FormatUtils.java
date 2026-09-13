package com.serenity.forum.common;

import java.time.Duration;
import java.time.Instant;
import java.util.Locale;

/**
 * Small helpers shared across the application.
 */
public final class FormatUtils {

    private static final Duration ONLINE_THRESHOLD = Duration.ofMinutes(5);

    private FormatUtils() {
        // Utility class, not meant to be instantiated.
    }

    /**
     * Returns {@code true} when the given instant is within the "online" window.
     */
    public static boolean isOnline(Instant lastSeenAt) {
        return lastSeenAt != null && lastSeenAt.isAfter(Instant.now().minus(ONLINE_THRESHOLD));
    }

    /**
     * Flattens a message body into a single line and trims it to the given
     * length, appending an ellipsis when the text had to be cut. Used to show
     * the reported content inline in the moderation queue, so a moderator can
     * read it without opening the thread.
     */
    public static String excerpt(String text, int maxLength) {
        if (text == null || text.isBlank()) {
            return "";
        }
        if (maxLength < 1) {
            throw new IllegalArgumentException("maxLength debe ser positivo");
        }
        String flat = text.strip().replaceAll("\\s+", " ");
        if (flat.length() <= maxLength) {
            return flat;
        }
        return flat.substring(0, maxLength).stripTrailing() + "…";
    }

    /**
     * Converts a free-text title into a URL friendly slug, e.g. {@code "¡Hola, mundo!"}
     * becomes {@code "hola-mundo"}.
     */
    public static String toSlug(String title) {
        String normalized = title.toLowerCase(Locale.ROOT)
                .replaceAll("[áàä]", "a")
                .replaceAll("[éèë]", "e")
                .replaceAll("[íìï]", "i")
                .replaceAll("[óòö]", "o")
                .replaceAll("[úùü]", "u")
                .replaceAll("ñ", "n");
        String slug = normalized.replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+", "")
                .replaceAll("-+$", "");
        return slug.isBlank() ? "hilo" : slug;
    }
}
