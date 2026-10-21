package com.serenity.forum.safety;

import com.serenity.forum.ai.AiCapability;
import com.serenity.forum.ai.AiLocality;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * The shipped provider on top of a fixed lexicon: it signs every verdict,
 * lowers HIGH to MEDIUM only when every match is softened, and never
 * invents a match or raises a severity.
 */
class LocalRiskClassifierTest {

    private final SafetyTermRepository terms = mock(SafetyTermRepository.class);
    private final LocalRiskClassifier classifier = new LocalRiskClassifier(new SafetyLexicon(terms));

    LocalRiskClassifierTest() {
        when(terms.findByEnabledTrue()).thenReturn(List.of(
                new SafetyTerm("quiero morirme", SafetySeverity.HIGH),
                new SafetyTerm("quitarme la vida", SafetySeverity.HIGH),
                new SafetyTerm("no le importo a nadie", SafetySeverity.MEDIUM)));
    }

    @Test
    void itIsALocalProviderOfRiskClassification() {
        assertThat(classifier.id()).isEqualTo("local-rules");
        assertThat(classifier.locality()).isEqualTo(AiLocality.LOCAL);
        assertThat(classifier.supports(AiCapability.RISK_CLASSIFICATION)).isTrue();
    }

    @Test
    void aPlainHighMatchStaysHighAndCarriesNoNote() {
        SafetyScreening verdict = classifier.assess("Últimamente quiero morirme y no sé qué hacer.");

        assertThat(verdict.severity()).isEqualTo(SafetySeverity.HIGH);
        assertThat(verdict.terms()).containsExactly("quiero morirme");
        assertThat(verdict.assessedBy()).isEqualTo("local-rules");
        assertThat(verdict.note()).isNull();
    }

    @Test
    void aNegatedHighMatchIsLoweredToMediumWithANoteForTheReviewer() {
        SafetyScreening verdict = classifier.assess("No quiero morirme, solo estoy agotada.");

        assertThat(verdict.matched()).as("the signal still opens").isTrue();
        assertThat(verdict.severity()).isEqualTo(SafetySeverity.MEDIUM);
        assertThat(verdict.terms()).containsExactly("quiero morirme");
        assertThat(verdict.note()).contains("negación").contains("rebajada de alta a media")
                .contains("leer el mensaje completo");
        assertThat(verdict.note().length()).isLessThanOrEqualTo(200);
    }

    @Test
    void oneSeriousMatchAmongSoftenedOnesKeepsTheTextHigh() {
        SafetyScreening verdict = classifier.assess("No quiero morirme jaja. Pero sí pienso en quitarme la vida.");

        assertThat(verdict.severity()).isEqualTo(SafetySeverity.HIGH);
        assertThat(verdict.terms()).containsExactly("quiero morirme", "quitarme la vida");
        assertThat(verdict.note()).isNull();
    }

    @Test
    void aSoftenedMediumMatchStaysMediumAndStillExplainsItself() {
        SafetyScreening verdict = classifier.assess("Tampoco es que no le importo a nadie, es broma.");

        assertThat(verdict.severity()).isEqualTo(SafetySeverity.MEDIUM);
        assertThat(verdict.note()).contains("negación").doesNotContain("rebajada");
    }

    @Test
    void textWithoutAMatchIsSignedButEmpty() {
        SafetyScreening verdict = classifier.assess("Hoy ha sido un día normal.");

        assertThat(verdict.matched()).isFalse();
        assertThat(verdict.assessedBy()).isEqualTo("local-rules");
        assertThat(verdict.note()).isNull();
    }
}
