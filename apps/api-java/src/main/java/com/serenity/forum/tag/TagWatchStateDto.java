package com.serenity.forum.tag;

/**
 * Watch state of a tag for the caller: whether they watch it and how many
 * members do.
 */
public record TagWatchStateDto(boolean watching, long watchers) {
}
