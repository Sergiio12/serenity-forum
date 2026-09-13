package com.serenity.forum.user;

import com.serenity.forum.common.FormatUtils;
import com.serenity.forum.trophy.MemberTitle;
import org.springframework.stereotype.Component;

/**
 * Maps {@link ForumUser} entities to their public DTO representations.
 */
@Component
public class UserMapper {

    private final SettingsService settingsService;

    public UserMapper(SettingsService settingsService) {
        this.settingsService = settingsService;
    }

    /**
     * Builds the compact card used in member lists and author chips,
     * hiding presence when the member chose to browse privately.
     */
    public MemberCardDto toCard(ForumUser user) {
        boolean presenceVisible = settingsService.isOnlineVisible(user);
        return new MemberCardDto(user.getUsername(), user.getRole().name(),
                MemberTitle.resolve(user.getTrophyPoints()).getDisplayName(), user.getTrophyPoints(),
                user.getPostCount(), user.getLikesReceived(), user.isStaff(),
                presenceVisible && FormatUtils.isOnline(user.getLastSeenAt()), user.getCreatedAt(),
                user.isBanned(), user.getMutedUntil(), presenceVisible ? user.getLastSeenAt() : null);
    }

    /**
     * The signature rendered under this member's messages, or null when
     * the member disabled it.
     */
    public String signatureOf(ForumUser user) {
        return settingsService.signatureOf(user);
    }

    /**
     * Builds the private representation of the logged-in member.
     */
    public SelfDto toSelf(ForumUser user) {
        return new SelfDto(user.getId(), user.getUsername(), user.getEmail(), user.getRole().name(),
                MemberTitle.resolve(user.getTrophyPoints()).getDisplayName(), user.getBio(), user.getTrophyPoints(),
                user.getPostCount(), user.getLikesReceived(), user.getCreatedAt(), user.getLocation(),
                user.getSignature(), user.getBirthDate(), user.getGender(), user.isTotpEnabled());
    }
}
