package com.serenity.forum.safety;

import com.serenity.forum.automod.WordMatcher;

import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Reads around a lexicon match for the two cues that most often turn a
 * worrying phrase into a false alarm: a negation right before it («no quiero
 * morirme») and a joking tone next to it («quiero morirme jajaja»). Pure
 * functions over normalised text; every doubt resolves towards «not
 * softened», because the cost of a missed cue is one more signal for the
 * team and the cost of an invented cue is a person nobody looked at.
 */
final class RiskCues {

    /** How many words before the match a negation still refers to it. */
    static final int NEGATION_WINDOW = 3;

    static final String NEGATION = "negación";
    static final String HUMOUR = "tono de broma";

    private static final List<String> NEGATIONS = List.of("no", "nunca", "jamas", "ni", "tampoco", "sin");
    private static final List<String> HUMOUR_WORDS = List.of("broma", "bromeo", "bromeando", "bromeaba", "bromas",
            "cona", "ironia", "ironico", "ironica", "sarcasmo");
    private static final Pattern LAUGH = Pattern.compile("^(?:(?:j[aeiou]+){2,}j?|x+d+|lol+|jsjs+)$");
    private static final Pattern CLAUSE = Pattern.compile("[.!?;,:\\n()\\[\\]]+");
    private static final Pattern SENTENCE = Pattern.compile("[.!?\\n]+");
    private static final Pattern WORD_BREAK = Pattern.compile("[^\\p{L}\\p{N}]+");

    private RiskCues() {
        // Utility class, not meant to be instantiated.
    }

    /**
     * Whether every occurrence of the pattern in the text is softened by a
     * cue, and which cue. Text and pattern must already be normalised with
     * {@link WordMatcher#normalize}. Empty when any occurrence stands alone.
     */
    static Optional<String> softened(String text, String pattern) {
        if (text == null || pattern == null || pattern.isBlank()) {
            return Optional.empty();
        }
        boolean negated = false;
        boolean joking = false;
        boolean seen = false;
        String[] sentences = SENTENCE.split(text);
        for (int s = 0; s < sentences.length; s++) {
            if (!WordMatcher.matches(sentences[s], pattern)) {
                continue;
            }
            seen = true;
            String next = s + 1 < sentences.length ? sentences[s + 1] : "";
            boolean humour = hasHumour(sentences[s]) || hasHumour(next);
            for (String clause : CLAUSE.split(sentences[s])) {
                String trimmed = clause.trim();
                if (!WordMatcher.matches(trimmed, pattern)) {
                    continue;
                }
                boolean negation = negatedBefore(trimmed, pattern);
                if (!negation && !humour) {
                    return Optional.empty();
                }
                negated |= negation;
                joking |= humour;
            }
        }
        if (!seen) {
            return Optional.empty();
        }
        if (negated && joking) {
            return Optional.of(NEGATION + " o " + HUMOUR);
        }
        return Optional.of(negated ? NEGATION : HUMOUR);
    }

    private static boolean negatedBefore(String clause, String pattern) {
        boolean phrase = pattern.indexOf(' ') >= 0;
        int at = clause.indexOf(pattern);
        boolean seen = false;
        while (at >= 0) {
            int end = at + pattern.length();
            boolean wholeWord = phrase || ((at == 0 || !Character.isLetterOrDigit(clause.charAt(at - 1)))
                    && (end >= clause.length() || !Character.isLetterOrDigit(clause.charAt(end))));
            if (wholeWord) {
                seen = true;
                if (!negationWithin(clause.substring(0, at).trim())) {
                    return false;
                }
            }
            at = clause.indexOf(pattern, at + 1);
        }
        return seen;
    }

    private static boolean negationWithin(String before) {
        if (before.isEmpty()) {
            return false;
        }
        String[] words = before.split(" ");
        for (int i = Math.max(0, words.length - NEGATION_WINDOW); i < words.length; i++) {
            if (NEGATIONS.contains(words[i])) {
                return true;
            }
        }
        return false;
    }

    private static boolean hasHumour(String sentence) {
        if (sentence.isBlank()) {
            return false;
        }
        for (String word : WORD_BREAK.split(sentence.trim())) {
            if (LAUGH.matcher(word).matches()) {
                return true;
            }
        }
        for (String word : HUMOUR_WORDS) {
            if (WordMatcher.matches(sentence, word)) {
                return true;
            }
        }
        return false;
    }
}
