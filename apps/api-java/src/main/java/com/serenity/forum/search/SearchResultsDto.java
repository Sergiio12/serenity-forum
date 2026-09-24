package com.serenity.forum.search;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.user.MemberCardDto;

/**
 * Combined results of a forum search across threads, messages and members.
 */
public record SearchResultsDto(String query, PageResponse<ThreadListItemDto> threads,
        PageResponse<PostWithThreadDto> posts, PageResponse<MemberCardDto> members) {

    /**
     * A message result enriched with the context of its thread and forum,
     * the same shape as an item of the «what's new» feed so the client can
     * render both with one template.
     */
    public record PostWithThreadDto(PostDto post, Long threadId, String threadKey, String threadTitle,
            String categorySlug, String categoryName) {
    }
}
