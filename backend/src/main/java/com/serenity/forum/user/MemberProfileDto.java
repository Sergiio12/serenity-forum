package com.serenity.forum.user;

import com.serenity.forum.trophy.UserTrophyDto;

import java.time.Instant;
import java.util.List;

/**
 * Full public profile of a member: statistics, trophies and recent activity.
 */
public record MemberProfileDto(MemberCardDto member, String bio, String location, List<UserTrophyDto> trophies,
        List<RecentThreadDto> recentThreads, List<RecentPostDto> recentPosts, long followersCount,
        long followingCount, boolean viewerFollows, String coverStyle) {

    /**
     * A thread recently created by the member.
     */
    public record RecentThreadDto(Long id, String title, String categorySlug, String categoryName, long replyCount,
            Instant createdAt) {
    }

    /**
     * A message recently written by the member.
     */
    public record RecentPostDto(Long id, Long threadId, String threadTitle, String excerpt, Instant createdAt) {
    }
}
