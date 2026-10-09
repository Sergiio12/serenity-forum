package com.serenity.forum.thread;

import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.tag.TagDto;
import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * Compact thread representation used in board listings and the watched list.
 *
 * <p>{@code lastPostAuthorUsername}, {@code lastPostKey} and
 * {@code lastPostAvatarUrl} name the newest message the community can read
 * —the "latest reply" column—; all three are null while the thread has no
 * visible message (an opening still in quarantine).</p>
 */
public record ThreadListItemDto(Long id, String publicKey, String title, boolean sticky, boolean locked,
        long replyCount, long viewCount, Instant createdAt, Instant lastPostAt, MemberCardDto author,
        String categorySlug, String categoryName, boolean solved, PrefixDto prefix, List<TagDto> tags,
        String lastPostAuthorUsername, String lastPostKey, String lastPostAvatarUrl) {
}
