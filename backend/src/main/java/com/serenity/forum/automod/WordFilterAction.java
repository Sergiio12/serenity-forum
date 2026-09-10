package com.serenity.forum.automod;

/**
 * What happens to a message that trips a word filter.
 */
public enum WordFilterAction {

    /** The message is held in the quarantine queue until the staff reviews it. */
    QUARANTINE,

    /** The message is refused and never reaches the community. */
    BLOCK
}
