package com.serenity.forum.safety;

/**
 * Projection of one kept signal for the per-term review metrics: the terms as
 * stored (comma separated) and the outcome a person gave it, null while open.
 */
public record SafetyTermOutcome(String matchedTerms, SafetyOutcome outcome) {
}
