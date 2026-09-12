package com.serenity.forum.watch;

import com.serenity.forum.thread.ThreadListItemDto;

import java.time.Instant;

/**
 * A watched thread with its unread activity flag.
 */
public record WatchedThreadDto(ThreadListItemDto thread, boolean hasNewActivity, Instant watchingSince) {
}
