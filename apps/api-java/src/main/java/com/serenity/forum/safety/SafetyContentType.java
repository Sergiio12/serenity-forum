package com.serenity.forum.safety;

/**
 * Which kind of content a signal points at. The title of a thread is screened
 * together with its opening message, so it does not need a kind of its own.
 * Private conversations are deliberately absent: the lexicon never reads
 * them (ADR 0012).
 */
public enum SafetyContentType {
    POST,
    PROFILE_POST,
    PROFILE_COMMENT
}
