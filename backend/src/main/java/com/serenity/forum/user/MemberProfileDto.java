package com.serenity.forum.user;

import com.serenity.forum.trophy.UserTrophyDto;

import java.time.Instant;
import java.util.List;

/**
 * Full public profile of a member: statistics, trophies and recent activity.
 * The viewer-relative flags are authoritative: the API decides whether the
 * current viewer may ignore or report this member, so staff authority is
 * enforced even if the client renders the wrong buttons.
 */
public record MemberProfileDto(MemberCardDto member, String bio, String location, java.time.LocalDate birthDate,
        List<UserTrophyDto> trophies, List<RecentThreadDto> recentThreads, List<RecentPostDto> recentPosts,
        long followersCount, long followingCount, boolean viewerFollows, boolean viewerIgnores,
        boolean birthdayToday, String coverStyle, boolean viewerCanIgnore, boolean viewerCanReport) {

    /**
     * Returns a copy of this profile with the viewer-relative flags set:
     * whether the viewer ignores the member and whether today is their
     * birthday. The authority flags (can ignore / can report) are kept as
     * computed when the profile was built.
     */
    public MemberProfileDto withViewerContext(boolean ignored, boolean birthdayToday) {
        return new MemberProfileDto(member, bio, location, birthDate, trophies, recentThreads, recentPosts,
                followersCount, followingCount, viewerFollows, ignored, birthdayToday, coverStyle,
                viewerCanIgnore, viewerCanReport);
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
