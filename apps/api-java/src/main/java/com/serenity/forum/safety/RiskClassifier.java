package com.serenity.forum.safety;

import com.serenity.forum.ai.AiProvider;

/**
 * Port of the safety domain towards whoever can read a text and say how
 * worried the team should be. Implementations are {@code AiProvider}s and
 * are only ever called through the {@code AiGateway}, which gives them a
 * time budget and a fallback; a classifier that throws or hangs costs the
 * member nothing, because the lexicon answers in its place.
 *
 * <p>Contract, fixed by ADR 0012 and ADR 0014: a classifier never blocks or
 * holds a message, never raises a severity above what the lexicon curated
 * by the administration says, and never diagnoses: its note describes the
 * text, not the person.</p>
 */
public interface RiskClassifier extends AiProvider {

    /** Assesses the text. {@code null} or blank text never matches. */
    SafetyScreening assess(String text);
}
