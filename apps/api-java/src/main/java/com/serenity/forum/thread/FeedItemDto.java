package com.serenity.forum.thread;

import com.serenity.forum.post.PostDto;

/**
 * An entry of the global latest-messages feed ("what's new").
 */
public record FeedItemDto(PostDto post, Long threadId, String threadKey, String threadTitle, String categorySlug,
        String categoryName) {
}
