package com.serenity.forum.post;

import java.util.Locale;

/**
 * The six XenForo style reactions members can give to a message, with the
 * weight each one adds to the author's reaction score.
 */
public enum ReactionType {

    LIKE("Me gusta", 1),
    LOVE("Me encanta", 1),
    HAHA("Jaja", 1),
    WOW("Guau", 1),
    SAD("Triste", 0),
    ANGRY("Enfadado", -1);

    private final String displayName;
    private final int score;

    ReactionType(String displayName, int score) {
        this.displayName = displayName;
        this.score = score;
    }

    public String getDisplayName() {
        return displayName;
    }

    public int getScore() {
        return score;
    }

    /**
     * Parses a reaction type name, failing softly with {@code null} like the
     * API contract requires (400).
     */
    public static ReactionType fromName(String raw) {
        if (raw == null) {
            return null;
        }
        try {
            return valueOf(raw.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            return null;
        }
    }
}
