package com.serenity.forum.safety;

import com.serenity.forum.automod.WordMatcher;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Reads the lexicon and screens text against it.
 *
 * <p>The enabled entries are kept in a snapshot that is refreshed at most
 * once a minute and immediately after any change made through this
 * instance: screening happens on every message written, and the table is
 * tiny and almost never changes, so reading it for each message is a cost
 * with no benefit. The TTL —rather than a change notification— is what lets
 * several instances of the application agree within a minute without any
 * shared infrastructure.</p>
 */
@Component
public class SafetyLexicon {

    private static final long SNAPSHOT_TTL_MILLIS = 60_000;

    private final SafetyTermRepository terms;

    private volatile List<SafetyTerm> snapshot = List.of();
    private volatile long snapshotTakenAt;
    private volatile boolean stale = true;

    public SafetyLexicon(SafetyTermRepository terms) {
        this.terms = terms;
    }

    /**
     * Screens the text. {@code null} or blank text never matches.
     */
    public SafetyScreening screen(String text) {
        if (text == null || text.isBlank()) {
            return new SafetyScreening(null, List.of());
        }
        SafetySeverity strongest = null;
        List<String> matched = new ArrayList<>();
        for (SafetyTerm term : enabledTerms()) {
            if (!WordMatcher.matches(text, term.getPattern())) {
                continue;
            }
            matched.add(term.getPattern());
            if (strongest == null || term.getSeverity() == SafetySeverity.HIGH) {
                strongest = term.getSeverity();
            }
        }
        return new SafetyScreening(strongest, List.copyOf(matched));
    }

    /** Forces the next screening to read the table again. */
    public void invalidate() {
        stale = true;
    }

    private List<SafetyTerm> enabledTerms() {
        long now = System.currentTimeMillis();
        if (stale || now - snapshotTakenAt > SNAPSHOT_TTL_MILLIS) {
            snapshot = List.copyOf(terms.findByEnabledTrue());
            snapshotTakenAt = now;
            stale = false;
        }
        return snapshot;
    }
}
