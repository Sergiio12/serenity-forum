package com.serenity.forum.common;

import java.util.Locale;
import java.util.function.Function;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * Resolution of the id-shaped path variables. Public URLs travel with the
 * random public key of the entity; the internal consoles (moderation,
 * administration) still hand over the numeric id. Anything that matches
 * neither shape is a plain 404, so the key space leaks no existence oracle.
 */
public final class PublicRef {

    private static final Pattern PUBLIC_KEY = Pattern.compile(
            "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

    private PublicRef() {
        // Utility holder.
    }

    /**
     * Internal id named by the path variable: looks the reference up as a
     * public key first —exactly what the public routes send— and falls back
     * to the numeric id that the staff consoles keep using.
     */
    public static <T> Long idOf(String ref, Function<String, java.util.Optional<T>> byKey,
            Function<T, Long> idGetter, String missingMessage) {
        String normalized = ref == null ? "" : ref.trim().toLowerCase(Locale.ROOT);
        if (PUBLIC_KEY.matcher(normalized).matches()) {
            return byKey.apply(normalized).map(idGetter)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, missingMessage));
        }
        if (!normalized.isEmpty() && normalized.chars().allMatch(Character::isDigit)) {
            try {
                return Long.valueOf(normalized);
            } catch (NumberFormatException overflow) {
                // Absurdly long digit strings take the 404 path, not a 500.
            }
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, missingMessage);
    }
}
