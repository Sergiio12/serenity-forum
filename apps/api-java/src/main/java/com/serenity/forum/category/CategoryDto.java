package com.serenity.forum.category;

/**
 * Representation of a board with its counters and latest activity.
 */
public record CategoryDto(String slug, String name, String description, long threadsCount, long messagesCount,
        LatestPostDto latestPost, boolean unread, long newThreads) {
}
