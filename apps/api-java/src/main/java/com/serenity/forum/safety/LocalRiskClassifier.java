package com.serenity.forum.safety;

import com.serenity.forum.ai.AiCapability;
import com.serenity.forum.ai.AiLocality;
import com.serenity.forum.automod.WordMatcher;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * The provider the forum ships with: rules that run in this process, read
 * the lexicon the administration curates and look at the words around each
 * match. It never invents vocabulary and never raises a severity; the one
 * thing it does is lower a HIGH match to MEDIUM when every match is negated
 * or framed as a joke, so the team is not paged for «no quiero morirme, es
 * broma» while the signal still waits in the queue and the author is still
 * offered support. It is deliberately not a model: deterministic, free,
 * explainable in one sentence to the reviewer, and nothing leaves the server.
 */
@Component
public class LocalRiskClassifier implements RiskClassifier {

    /** Recorded next to every verdict this classifier signs. */
    public static final String ID = "local-rules";

    private final SafetyLexicon lexicon;

    public LocalRiskClassifier(SafetyLexicon lexicon) {
        this.lexicon = lexicon;
    }

    @Override
    public String id() {
        return ID;
    }

    @Override
    public AiLocality locality() {
        return AiLocality.LOCAL;
    }

    @Override
    public Set<AiCapability> capabilities() {
        return Set.of(AiCapability.RISK_CLASSIFICATION);
    }

    @Override
    public SafetyScreening assess(String text) {
        SafetyScreening base = lexicon.screen(text);
        if (!base.matched()) {
            return base.signedBy(ID);
        }
        String normalized = WordMatcher.normalize(text);
        Set<String> cues = new LinkedHashSet<>();
        for (String term : base.terms()) {
            var cue = RiskCues.softened(normalized, WordMatcher.normalize(term));
            if (cue.isEmpty()) {
                return base.signedBy(ID);
            }
            cues.add(cue.get());
        }
        boolean lowered = base.severity() == SafetySeverity.HIGH;
        SafetySeverity severity = lowered ? SafetySeverity.MEDIUM : base.severity();
        return new SafetyScreening(severity, base.terms(), ID, note(cues, lowered));
    }

    private static String note(Set<String> cues, boolean lowered) {
        List<String> parts = new ArrayList<>();
        parts.add("Las coincidencias aparecen con " + String.join(" o ", cues) + ".");
        if (lowered) {
            parts.add("Severidad rebajada de alta a media.");
        }
        parts.add("Conviene leer el mensaje completo.");
        return String.join(" ", parts);
    }
}
