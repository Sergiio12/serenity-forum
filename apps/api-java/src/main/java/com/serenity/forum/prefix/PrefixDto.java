package com.serenity.forum.prefix;

/**
 * Public representation of a thread prefix.
 */
public record PrefixDto(String key, String title, String cssClass) {

    /**
     * Maps a prefix entity to its public shape.
     */
    public static PrefixDto from(ThreadPrefix prefix) {
        return new PrefixDto(prefix.getPrefixKey(), prefix.getTitle(), prefix.getCssClass());
    }
}
