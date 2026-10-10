package com.serenity.forum.search;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Turns text into the index terms of the forum's own search (ADR 0025).
 * Deterministic and dependency-free: lower case, accents folded (so
 * «ansiedad» finds «Ansiedad» and «rutina» finds «Rutína»), split on anything
 * that is not a letter or digit, Spanish stopwords dropped, a light plural
 * stem («emociones» and «emoción» share a term). The same analyzer runs over
 * the documents when they are indexed and over the query when it is
 * searched, which is the whole contract: whatever it does, it does it on both
 * sides. {@link #VERSION} bumps whenever its output changes, so a start-up
 * finds the stored index stale and rebuilds it.
 */
public final class SearchAnalyzer {

    /** Bump whenever {@link #terms} may yield a different output for the same input. */
    public static final int VERSION = 1;

    /** Longest term kept; longer tokens are cut, not dropped, so a long slug still matches by its head. */
    public static final int MAX_TERM_LENGTH = 40;

    /** Shortest token kept, aligned with the minimum query length of the API. */
    public static final int MIN_TERM_LENGTH = 2;

    /** Highest frequency a repeated body word counts for, so a word repeated fifty times does not dominate. */
    public static final int MAX_BODY_WEIGHT = 5;

    /** Weight of a term coming from a title, a tag or a forum name: one of them outranks a body mention. */
    public static final int FIELD_WEIGHT = 5;

    private static final Set<String> STOPWORDS = Set.of(
            "a", "al", "algo", "ante", "antes", "aqui", "asi", "aun", "bien", "cada", "como", "con", "contra",
            "cual", "cuando", "de", "del", "desde", "donde", "dos", "e", "el", "ella", "ellas", "ellos", "en",
            "entre", "era", "eran", "es", "esa", "esas", "ese", "eso", "esos", "esta", "estaba", "estan", "estar",
            "estas", "este", "esto", "estos", "estoy", "fue", "fui", "ha", "hace", "han", "has", "hasta", "hay",
            "he", "hemos", "la", "las", "le", "les", "lo", "los", "mas", "me", "mi", "mis", "mucho", "muy", "nada",
            "ni", "no", "nos", "nosotros", "nuestra", "nuestro", "o", "os", "otra", "otro", "para", "pero", "poco",
            "por", "porque", "que", "quien", "se", "sea", "ser", "si", "sido", "sin", "sobre", "solo", "son",
            "soy", "su", "sus", "tambien", "tan", "tanto", "te", "tengo", "ti", "tiene", "tienen", "todo", "todos",
            "tu", "tus", "un", "una", "uno", "unos", "ya", "yo",
            "and", "are", "but", "for", "the", "this", "with", "you");

    private static final Set<Character> VOWELS = Set.of('a', 'e', 'i', 'o', 'u');

    private SearchAnalyzer() {
    }

    /**
     * The distinct terms of a text in order of first appearance, with how
     * many times each one occurs. Empty for null, blank or all-stopword text.
     */
    public static Map<String, Integer> frequencies(String text) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (String term : terms(text)) {
            counts.merge(term, 1, Integer::sum);
        }
        return counts;
    }

    /** Every term of a text, in order, repeats included. */
    public static List<String> terms(String text) {
        List<String> out = new ArrayList<>();
        if (text == null || text.isBlank()) {
            return out;
        }
        String folded = fold(text);
        StringBuilder token = new StringBuilder();
        for (int i = 0; i <= folded.length(); i++) {
            char c = i < folded.length() ? folded.charAt(i) : ' ';
            if (Character.isLetterOrDigit(c)) {
                token.append(c);
                continue;
            }
            if (token.length() > 0) {
                String term = normalizeToken(token.toString());
                if (term != null) {
                    out.add(term);
                }
                token.setLength(0);
            }
        }
        return out;
    }

    /**
     * The terms of a query, deduplicated and in order; a query made only of
     * stopwords or one-letter tokens yields nothing, which the search answers
     * with no results rather than with everything.
     */
    public static List<String> queryTerms(String query) {
        return new ArrayList<>(frequencies(query).keySet());
    }

    /** Lower case without diacritics: «Emoción» becomes «emocion», «mañana» becomes «manana». */
    static String fold(String text) {
        String decomposed = Normalizer.normalize(text.toLowerCase(Locale.ROOT), Normalizer.Form.NFD);
        StringBuilder out = new StringBuilder(decomposed.length());
        for (int i = 0; i < decomposed.length(); i++) {
            char c = decomposed.charAt(i);
            if (Character.getType(c) != Character.NON_SPACING_MARK) {
                out.append(c);
            }
        }
        return out.toString();
    }

    private static String normalizeToken(String token) {
        if (token.length() < MIN_TERM_LENGTH || STOPWORDS.contains(token)) {
            return null;
        }
        String stemmed = stem(token);
        return stemmed.length() > MAX_TERM_LENGTH ? stemmed.substring(0, MAX_TERM_LENGTH) : stemmed;
    }

    /**
     * Spanish plurals, lightly: «emociones» → «emocion», «rutinas» → «rutina»,
     * «meses» is left alone (too short to be sure). Digits are never stemmed.
     */
    static String stem(String token) {
        int length = token.length();
        if (Character.isDigit(token.charAt(length - 1))) {
            return token;
        }
        if (length > 5 && token.endsWith("es") && !VOWELS.contains(token.charAt(length - 3))) {
            return token.substring(0, length - 2);
        }
        if (length > 4 && token.endsWith("s") && VOWELS.contains(token.charAt(length - 2))) {
            return token.substring(0, length - 1);
        }
        return token;
    }
}
