package com.serenity.forum.safety;

import java.util.List;

/**
 * Result of screening one piece of content against the lexicon.
 *
 * @param severity the strongest severity among the matches
 * @param terms    the patterns that matched, in lexicon order
 */
public record SafetyScreening(SafetySeverity severity, List<String> terms) {

    /** Whether anything matched at all. */
    public boolean matched() {
        return severity != null && !terms.isEmpty();
    }
}
