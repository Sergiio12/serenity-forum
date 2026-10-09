package com.serenity.forum.safety;

import java.util.List;

/**
 * Result of screening one piece of content.
 *
 * @param severity   the strongest severity among the matches, {@code null} when nothing matched
 * @param terms      the lexicon patterns that matched, in lexicon order
 * @param assessedBy who produced the verdict ({@code lexicon} or the id of an {@code AiProvider})
 * @param note       what the assessor wants the reviewer to know, or {@code null}
 */
public record SafetyScreening(SafetySeverity severity, List<String> terms, String assessedBy, String note) {

    /** Who answers when no provider does: the plain lexicon. */
    public static final String LEXICON = "lexicon";

    /** A plain lexicon verdict, with nothing to add. */
    public SafetyScreening(SafetySeverity severity, List<String> terms) {
        this(severity, terms, LEXICON, null);
    }

    /** Whether anything matched at all. */
    public boolean matched() {
        return severity != null && !terms.isEmpty();
    }

    /** The same verdict signed by another assessor. */
    public SafetyScreening signedBy(String assessor) {
        return new SafetyScreening(severity, terms, assessor, note);
    }
}
