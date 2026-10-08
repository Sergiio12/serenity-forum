package com.serenity.forum.safety;

/**
 * Where a signal came from.
 */
public enum SafetySignalSource {

    /** The content matched the safety lexicon when it was written. */
    LEXICON,

    /** A member said they are worried about the author («Me preocupa esta persona»). */
    MEMBER_REPORT
}
