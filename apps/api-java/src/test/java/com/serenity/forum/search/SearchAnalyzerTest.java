package com.serenity.forum.search;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** The analyzer alone: the contract both sides of the index rely on. */
class SearchAnalyzerTest {

    @Test
    void foldsCaseAccentsAndPunctuation() {
        assertThat(SearchAnalyzer.terms("¡Respiración, Ansiedad... y MAÑANA!"))
                .containsExactly("respiracion", "ansiedad", "manana");
    }

    @Test
    void dropsStopwordsAndTooShortTokens() {
        assertThat(SearchAnalyzer.terms("el a de la y con para un 7 ok x"))
                .containsExactly("ok");
    }

    @Test
    void stemsSpanishPluralsLightly() {
        assertThat(SearchAnalyzer.stem("emociones")).isEqualTo("emocion");
        assertThat(SearchAnalyzer.stem("rutinas")).isEqualTo("rutina");
        assertThat(SearchAnalyzer.stem("tecnicas")).isEqualTo("tecnica");
        // Too short to be sure, or not a plural shape: left alone.
        assertThat(SearchAnalyzer.stem("meses")).isEqualTo("mese");
        assertThat(SearchAnalyzer.stem("tres")).isEqualTo("tres");
        assertThat(SearchAnalyzer.stem("crisis")).isEqualTo("crisi");
        assertThat(SearchAnalyzer.stem("2026")).isEqualTo("2026");
        assertThat(SearchAnalyzer.stem("lunes")).isEqualTo("lune");
        // Whatever it does, it does the same to the query: that is the only promise.
        assertThat(SearchAnalyzer.queryTerms("Emociones")).isEqualTo(SearchAnalyzer.queryTerms("emoción"));
    }

    @Test
    void countsFrequenciesAndCutsLongTokens() {
        Map<String, Integer> counts = SearchAnalyzer.frequencies("calma calma CALMA tormenta");
        assertThat(counts).containsEntry("calma", 3).containsEntry("tormenta", 1);
        String longToken = "a".repeat(60);
        assertThat(SearchAnalyzer.terms(longToken)).containsExactly("a".repeat(SearchAnalyzer.MAX_TERM_LENGTH));
        assertThat(SearchAnalyzer.terms(null)).isEmpty();
        assertThat(SearchAnalyzer.terms("   ")).isEmpty();
    }

    /**
     * S-65: the last query term reaches the index as a {@code LIKE} prefix
     * ({@code :prefix = term + "%"}), so the analyzer must never let a
     * wildcard or an escape character through, whatever the person typed.
     */
    @Test
    void queryTermsNeverCarryLikeWildcardsOrEscapes() {
        assertThat(SearchAnalyzer.queryTerms("cal_ma% tor\\menta !ruido 100%")).containsExactly("cal", "ma", "tor",
                "menta", "ruido", "100");
        for (String term : SearchAnalyzer.queryTerms("_%!\\'\";--/* */ ca%_lma")) {
            assertThat(term).doesNotContain("%", "_", "!", "\\", "'", "\"", ";", "-", "/", "*", " ");
        }
        assertThat(SearchAnalyzer.queryTerms("%_!\\")).isEmpty();
    }
}
