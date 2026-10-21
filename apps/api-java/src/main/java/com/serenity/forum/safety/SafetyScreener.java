package com.serenity.forum.safety;

import com.serenity.forum.ai.AiCapability;
import com.serenity.forum.ai.AiGateway;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * What the rest of the safety domain calls to screen a text. It asks the
 * risk classifier through the gateway —time budget, breaker, counters— and
 * falls back to the plain lexicon whenever the classifier cannot answer, so
 * a message is never left unscreened and never delayed by the classifier.
 */
@Component
public class SafetyScreener {

    private final SafetyLexicon lexicon;
    private final AiGateway gateway;
    private final RiskClassifier classifier;

    public SafetyScreener(SafetyLexicon lexicon, AiGateway gateway, ObjectProvider<RiskClassifier> classifiers) {
        this.lexicon = lexicon;
        this.gateway = gateway;
        this.classifier = classifiers.getIfAvailable();
    }

    /** Screens the text; the answer always says who produced it. */
    public SafetyScreening screen(String text) {
        if (classifier == null || text == null || text.isBlank()) {
            return lexicon.screen(text);
        }
        return gateway.call(classifier, AiCapability.RISK_CLASSIFICATION, () -> classifier.assess(text),
                () -> lexicon.screen(text));
    }
}
