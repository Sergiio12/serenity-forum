package com.serenity.forum.user;

import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.auth.AuthenticatedMember;
import com.serenity.forum.auth.PasskeyCredentialRepository;
import com.serenity.forum.moderation.EffectivePermissions;
import com.serenity.forum.common.FormatUtils;
import com.serenity.forum.trophy.MemberTitle;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

/**
 * Maps {@link ForumUser} entities to their public DTO representations.
 */
@Component
public class UserMapper {

    private final SettingsService settingsService;
    private final EffectivePermissions permissions;
    private final PasskeyCredentialRepository passkeys;

    public UserMapper(SettingsService settingsService, EffectivePermissions permissions,
            PasskeyCredentialRepository passkeys) {
        this.passkeys = passkeys;
        this.settingsService = settingsService;
        this.permissions = permissions;
    }

    /**
     * Builds the compact card used in member lists and author chips, hiding
     * presence when the member chose to browse privately and hiding sanctions
     * from everybody except the member themselves and the staff.
     */
    public MemberCardDto toCard(ForumUser user) {
        return toCard(user, settingsService.read(user));
    }

    /** One card with the settings of the member already loaded ({@code null} when they have none). */
    public MemberCardDto toCard(ForumUser user, UserSettings settings) {
        boolean presenceVisible = SettingsService.isOnlineVisible(settings);
        boolean sanctionsVisible = sanctionsVisible(user);
        return new MemberCardDto(user.getUsername(), user.getRole().name(),
                MemberTitle.resolve(user.getTrophyPoints()).getDisplayName(), user.getTrophyPoints(),
                user.getPostCount(), user.getLikesReceived(), user.isStaff(),
                presenceVisible && FormatUtils.isOnline(user.getLastSeenAt()), user.getCreatedAt(),
                sanctionsVisible && user.isBanned(), sanctionsVisible ? user.getMutedUntil() : null,
                presenceVisible ? user.getLastSeenAt() : null, avatarUrl(user));
    }

    /**
     * The cards of a whole listing with the settings of every member loaded in
     * one query, keyed by member id. Each card used to read the settings of
     * its member on its own: a page of fifteen messages was fifteen queries,
     * the member directory as many as members on the page.
     */
    public Map<Long, MemberCardDto> toCards(Collection<ForumUser> users) {
        Map<Long, UserSettings> settings = settingsService.readAll(users);
        Map<Long, MemberCardDto> cards = new HashMap<>();
        for (ForumUser user : users) {
            cards.computeIfAbsent(user.getId(), id -> toCard(user, settings.get(id)));
        }
        return cards;
    }

    /**
     * Sanctions are staff knowledge, and this card is the most travelled payload
     * of the API: the public member list, the search —both open without an
     * account—, the author chip of every message, the participants of a
     * conversation, the followers of a profile. Filling {@code banned} and
     * {@code mutedUntil} for every caller published who was suspended or
     * silenced, and until when, which is moderation data about a member of a
     * support community: exactly what the private notes and the moderation
     * journal do not leak.
     *
     * <p>The two fields are now filled for the member the card belongs to —who
     * has every right to know their own state— and for the moderation staff,
     * following the same pattern as presence two lines above. The staff console
     * keeps its own view, {@code MemberContextDto}, which is gated by permission
     * rather than by role, so a delegated moderator loses nothing: the sanction
     * dossier was never read from a card.</p>
     */
    private static boolean sanctionsVisible(ForumUser user) {
        return AuditActors.currentMember()
                .map(viewer -> Objects.equals(viewer.getId(), user.getId()) || isStaff(viewer))
                .orElse(false);
    }

    /**
     * The role of the viewer travels in the authorities of the principal, which
     * the authentication filter rebuilds from the database row on every request,
     * so a demotion takes effect without waiting for the token to expire.
     */
    private static boolean isStaff(AuthenticatedMember viewer) {
        return viewer.getAuthorities().stream().map(GrantedAuthority::getAuthority)
                .anyMatch(authority -> authority.equals("ROLE_" + Role.STAFF.name())
                        || authority.equals("ROLE_" + Role.ADMIN.name()));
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
                user.getSignature(), user.getBirthDate(), user.getGender(), user.isTotpEnabled(), avatarUrl(user),
                settingsService.quietUntilOf(user), AccountDeletionService.scheduledFor(user),
                settingsService.langOf(user), permissions.of(user), (int) passkeys.countByUser(user));
    }

    /** Stable public URL: the storage key stays private and never enters JSON. */
    public static String avatarUrl(ForumUser user) {
        return user.getAvatarKey() == null ? null : "/api/members/" + user.getUsername() + "/avatar";
    }
}
