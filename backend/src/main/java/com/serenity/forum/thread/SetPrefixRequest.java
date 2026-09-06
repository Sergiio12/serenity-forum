package com.serenity.forum.thread;

/**
 * Payload for setting or clearing the prefix of a thread. A blank value
 * clears the prefix.
 */
public record SetPrefixRequest(String prefix) {
}
