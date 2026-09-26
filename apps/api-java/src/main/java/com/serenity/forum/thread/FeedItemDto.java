package com.serenity.forum.thread;

import com.serenity.forum.post.PostDto;

/**
 * An entry of the global latest-messages feed ("what's new").
 *
 * @param post          the message, as the viewer sees it (own reaction, ignored author…)
 * @param threadId      numeric id of the thread
 * @param threadKey     public key of the thread, what links should use
 * @param threadTitle   title of the thread
 * @param categorySlug  slug of the board the thread lives in
 * @param categoryName  name of that board
 * @param openingPost   whether the message is the one that opened the thread
 *                      ("opened a thread" rather than "replied in")
 */
public record FeedItemDto(PostDto post, Long threadId, String threadKey, String threadTitle, String categorySlug,
        String categoryName, boolean openingPost) {
}
