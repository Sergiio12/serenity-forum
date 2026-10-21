package com.serenity.forum.ai;

/**
 * Where the text goes when a provider works on it. The gateway refuses to
 * register an {@link #EXTERNAL} provider unless the configuration says the
 * owner decided so: a message of a member in difficulty never leaves the
 * process by accident.
 */
public enum AiLocality {

    /** Runs inside this process; no byte of the content leaves the server. */
    LOCAL,

    /** Sends content to a service outside this process. */
    EXTERNAL
}
