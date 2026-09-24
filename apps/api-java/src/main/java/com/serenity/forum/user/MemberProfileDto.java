package com.serenity.forum.user;

import com.serenity.forum.trophy.UserTrophyDto;

import java.time.Instant;
import java.util.List;

/**
 * Full public profile of a member, modeled after the classic XenForo member
 * page: identity line (role, gender, age, location), latest wall status,
 * statistics, trophies and recent activity. The viewer-relative flags are
 * authoritative: the API decides what the current viewer may do.
 *
 * <p>{@code warningPoints} is {@code null} for everybody except the member
 * themselves and the staff; {@code lastSection} is {@code null} when the
 * member hides their presence.</p>
 */
public record MemberProfileDto(MemberCardDto member, String bio, String location, java.time.LocalDate birthDate,
        String gender, Integer age, StatusDto status, List<UserTrophyDto> trophies,
        List<RecentThreadDto> recentThreads, List<RecentPostDto> recentPosts,
        long followersCount, long followingCount, boolean viewerFollows, boolean followsYou,
        boolean viewerIgnores, boolean birthdayToday, String lastSection, String coverStyle,
        boolean viewerCanIgnore, boolean viewerCanReport, Long warningPoints) {

    /**
     * Returns a copy of this profile with the viewer-relative flags set:
     * whether the viewer ignores the member and whether today is their
     * birthday. Everything else stays as computed when the profile was built.
     */
    public MemberProfileDto withViewerContext(boolean ignored, boolean birthdayToday) {
        return new MemberProfileDto(member, bio, location, birthDate, gender, age, status, trophies,
                recentThreads, recentPosts, followersCount, followingCount, viewerFollows, followsYou,
                ignored, birthdayToday, lastSection, coverStyle, viewerCanIgnore, viewerCanReport,
                warningPoints);
    }

    /**
     * The latest message the member wrote on their own wall, shown as their
     * status under the username, XenForo style. Visitors' greetings on the
     * wall do not count: they are somebody else's words.
     */
    public record StatusDto(String message, Instant createdAt) {
    }

    /**
     * A thread recently created by the member.
     */
    public record RecentThreadDto(Long id, String publicKey, String title, String categorySlug,
            String categoryName, long replyCount, Instant createdAt) {
    }

    /**
     * A message recently written by the member.
     */
    public record RecentPostDto(Long id, Long threadId, String threadKey, String threadTitle, String excerpt,
            Instant createdAt) {
    }
}
