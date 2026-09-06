package com.serenity.forum.user;

import com.serenity.forum.trophy.UserTrophyDto;

import java.time.Instant;
import java.util.List;

/**
 * Full public profile of a member: statistics, trophies and recent activity.
 */
public record MemberProfileDto(MemberCardDto member, String bio, String location, List<UserTrophyDto> trophies,
        List<RecentThreadDto> recentThreads, List<RecentPostDto> recentPosts, long followersCount,
        long followingCount, boolean viewerFollows, boolean viewerIgnores, String coverStyle) {

    /**
     * Returns a copy of this profile with the ignore flag set.
     */
    public MemberProfileDto withViewerIgnores(boolean ignored) {
        return new MemberProfileDto(member, bio, location, trophies, recentThreads, recentPosts,
                followersCount, followingCount, viewerFollows, ignored, coverStyle);
    }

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
