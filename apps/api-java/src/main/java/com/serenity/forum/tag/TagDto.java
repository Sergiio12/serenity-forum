package com.serenity.forum.tag;

/**
 * Public representation of a tag.
 */
public record TagDto(String slug, String title, long useCount) {

    /**
     * Maps a tag entity to its public shape.
     */
    public static TagDto from(Tag tag) {
        return new TagDto(tag.getSlug(), tag.getTitle(), tag.getUseCount());
    }
}
