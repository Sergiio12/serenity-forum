package com.serenity.forum.safety;

/**
 * What the team did after looking. Recorded so the response of the community
 * can be measured, and so a second reviewer knows the signal was not ignored.
 */
public enum SafetyOutcome {

    /** Someone reached out to the member with support and resources. */
    SUPPORT_OFFERED,

    /** Seen; the context did not call for an intervention. */
    NO_ACTION,

    /** The lexicon fired on a quote, a joke, a lyric, a clinical discussion… */
    FALSE_POSITIVE,

    /** Passed on to emergency services or to an external protocol. */
    ESCALATED
}
