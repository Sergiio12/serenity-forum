package com.serenity.forum.automod;

import java.text.Normalizer;
import java.util.Locale;

/**
 * Whole-word matching for the automoderation filters and the safety lexicon.
 * Patterns are plain text written by an administrator, never regular
 * expressions: a rule cannot change meaning, cannot escape its own literal and
 * cannot hang a request. Public so that both screenings share one
 * normalisation policy instead of two that drift apart.
 */
public final class WordMatcher {

    private WordMatcher() {
        // Utility class, not meant to be instantiated.
    }

    /**
     * True when the content contains the pattern: as a whole word when the
     * pattern is a single word (so {@code "spam"} does not catch
     * {@code "spamming"}) and as a phrase when it has spaces. Comparison
     * ignores case, accents and repeated whitespace.
     */
    public static boolean matches(String content, String pattern) {
        String text = normalize(content);
        String needle = normalize(pattern);
        if (needle.isEmpty()) {
            return false;
        }
        if (needle.indexOf(' ') >= 0) {
            return text.contains(needle);
        }
        int index = text.indexOf(needle);
        while (index >= 0) {
            int end = index + needle.length();
            boolean leftFree = index == 0 || !Character.isLetterOrDigit(text.charAt(index - 1));
            boolean rightFree = end >= text.length() || !Character.isLetterOrDigit(text.charAt(end));
            if (leftFree && rightFree) {
                return true;
            }
            index = text.indexOf(needle, index + 1);
        }
        return false;
    }

    /**
     * Lowercases and strips diacritics, so «CAFÉ» and «cafe» compare equal.
     * Used both when a rule is stored and when a message is screened.
     */
    public static String normalize(String text) {
        if (text == null) {
            return "";
        }
        String stripped = Normalizer.normalize(text, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return stripped.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim();
    }
}
