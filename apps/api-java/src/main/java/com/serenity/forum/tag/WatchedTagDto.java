package com.serenity.forum.tag;

import java.time.Instant;

/**
 * A tag in the member's watch list.
 */
public record WatchedTagDto(String slug, String title, long useCount, Instant since) {

    /** Maps a watch row to its public shape. */
    public static WatchedTagDto from(TagWatch watch) {
        Tag tag = watch.getTag();
        return new WatchedTagDto(tag.getSlug(), tag.getTitle(), tag.getUseCount(), watch.getCreatedAt());
    }
}
