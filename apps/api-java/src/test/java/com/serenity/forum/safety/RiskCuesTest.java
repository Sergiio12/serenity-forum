package com.serenity.forum.safety;

import com.serenity.forum.automod.WordMatcher;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The two cues, on the phrases of the seeded lexicon. Every doubtful case
 * must come out as «not softened».
 */
class RiskCuesTest {

    @Test
    void aNegationRightBeforeTheMatchSoftensIt() {
        assertThat(cue("No quiero morirme, de verdad.", "quiero morirme")).contains(RiskCues.NEGATION);
        assertThat(cue("Nunca he querido quitarme la vida.", "quitarme la vida")).contains(RiskCues.NEGATION);
        assertThat(cue("Ni quiero matarme ni nada parecido", "quiero matarme")).contains(RiskCues.NEGATION);
    }

    @Test
    void aNegationTooFarBackOrInAnotherClauseDoesNotCount() {
        assertThat(cue("No puedo más con esto, quiero quitarme la vida.", "quitarme la vida")).isEmpty();
        assertThat(cue("No es que esté bien: quiero morirme.", "quiero morirme")).isEmpty();
        assertThat(cue("No sé si ellos lo saben, pero quiero matarme.", "quiero matarme")).isEmpty();
    }

    @Test
    void thePatternsOwnNegationIsNotACue() {
        assertThat(cue("Es que no quiero seguir viviendo así.", "no quiero seguir viviendo")).isEmpty();
        assertThat(cue("Honestamente siento que no le importo a nadie.", "no le importo a nadie")).isEmpty();
    }

    @Test
    void aJokingToneInTheSameOrNextSentenceSoftensIt() {
        assertThat(cue("Con este examen quiero morirme jajaja", "quiero morirme")).contains(RiskCues.HUMOUR);
        assertThat(cue("Quiero matarme. Es broma, el partido fue horrible.", "quiero matarme"))
                .contains(RiskCues.HUMOUR);
        assertThat(cue("me quiero morir xD", "me quiero morir")).contains(RiskCues.HUMOUR);
    }

    @Test
    void aJokeFarAwayDoesNotReachTheMatch() {
        assertThat(cue("Jajaja qué bueno. Luego pasó algo. Ahora quiero morirme.", "quiero morirme")).isEmpty();
    }

    @Test
    void oneOccurrenceStandingAloneKeepsTheWholeTextSerious() {
        assertThat(cue("No quiero morirme... pero a veces quiero morirme.", "quiero morirme")).isEmpty();
    }

    @Test
    void bothCuesAreNamedWhenBothAppear() {
        assertThat(cue("No quiero matarme jaja, quiero dormir.", "quiero matarme"))
                .contains(RiskCues.NEGATION + " o " + RiskCues.HUMOUR);
    }

    @Test
    void textWithoutTheMatchOrWithoutAPatternIsNeverSoftened() {
        assertThat(cue("Hoy estoy mejor.", "quiero morirme")).isEmpty();
        assertThat(cue("No quiero morirme", "")).isEmpty();
        assertThat(RiskCues.softened(null, "x")).isEmpty();
    }

    private static Optional<String> cue(String text, String pattern) {
        return RiskCues.softened(WordMatcher.normalize(text), WordMatcher.normalize(pattern));
    }
}
