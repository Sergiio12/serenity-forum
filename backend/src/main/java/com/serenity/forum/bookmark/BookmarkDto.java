package com.serenity.forum.bookmark;

import com.serenity.forum.thread.ThreadListItemDto;

import java.time.Instant;

/**
 * One saved thread for the member bookmark list.
 */
public record BookmarkDto(Instant savedAt, ThreadListItemDto thread) {
}
