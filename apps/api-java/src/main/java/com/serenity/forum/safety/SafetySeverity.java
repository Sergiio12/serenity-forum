package com.serenity.forum.safety;

/**
 * How strongly the lexicon that matched expresses risk. It describes the
 * words, never the person: a HIGH match is a phrase that almost always means
 * someone is in danger or asking for help; a MEDIUM match is language that
 * often appears around risk and deserves a human look.
 */
public enum SafetySeverity {
    HIGH,
    MEDIUM
}
