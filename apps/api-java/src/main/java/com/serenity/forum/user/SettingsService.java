package com.serenity.forum.user;

import com.serenity.forum.ignore.UserIgnoreRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import com.serenity.forum.common.i18n.I18nConfig;

/**
 * Member settings: defaults on first use, privacy checks for private
 * messages and walls, presence visibility and signature rendering.
 */
@Service
public class SettingsService {

    /** The settings used when a member has not customized anything yet. */
    private static final String DEFAULT_COVER = "AURORA";

    private final UserSettingsRepository settingsRepository;
    private final UserFollowRepository followRepository;
    private final UserRepository userRepository;
    private final UserIgnoreRepository ignores;

    public SettingsService(UserSettingsRepository settingsRepository, UserFollowRepository followRepository,
            UserRepository userRepository, UserIgnoreRepository ignores) {
        this.settingsRepository = settingsRepository;
        this.followRepository = followRepository;
        this.userRepository = userRepository;
        this.ignores = ignores;
    }

    /**
     * Reads the settings of a member without creating them.
     */
    @Transactional(readOnly = true)
    public UserSettings read(ForumUser user) {
        return settingsRepository.findByUserId(user.getId()).orElse(null);
    }

    /**
     * The settings of every given member in one query, keyed by member id.
     * Members who never customized anything are absent, as {@link #read}
     * returns {@code null} for them. A page of messages or the member list
     * used to ask one query per card.
     */
    @Transactional(readOnly = true)
    public Map<Long, UserSettings> readAll(Collection<ForumUser> users) {
        Map<Long, UserSettings> found = new HashMap<>();
        if (users.isEmpty()) {
            return found;
        }
        for (UserSettings settings : settingsRepository.findByUserIdIn(
                users.stream().map(ForumUser::getId).filter(Objects::nonNull).distinct().toList())) {
            found.put(settings.getUser().getId(), settings);
        }
        return found;
    }

    /**
     * Loads or lazily creates the settings of the logged-in member.
     */
    @Transactional
    public UserSettings effective(ForumUser user) {
        return settingsRepository.findByUserId(user.getId())
                .orElseGet(() -> {
                    UserSettings created = new UserSettings();
                    created.setUser(user);
                    return settingsRepository.save(created);
                });
    }

    /**
     * Returns the settings of the logged-in member as a DTO.
     */
    @Transactional
    public UserSettingsDto dtoOf(String username) {
        return toDto(effective(requireUser(username)));
    }

    /**
     * The settings as a DTO without ever writing: a member who never opened
     * the settings page gets the defaults, not a freshly inserted row. For
     * read-only callers (the data export runs in a read-only transaction):
     * H2 would let {@link #dtoOf} insert there anyway, PostgreSQL refuses it.
     */
    @Transactional(readOnly = true)
    public UserSettingsDto snapshotOf(String username) {
        ForumUser user = requireUser(username);
        return toDto(settingsRepository.findByUserId(user.getId()).orElseGet(UserSettings::new));
    }

    /**
     * Applies the given changes to the member settings.
     */
    @Transactional
    public UserSettingsDto update(String username, UpdateUserSettingsRequest request) {
        UserSettings settings = effective(requireUser(username));
        if (request.showOnline() != null) {
            settings.setShowOnline(request.showOnline());
        }
        if (request.showBirthday() != null) {
            settings.setShowBirthday(request.showBirthday());
        }
        if (request.dmPolicy() != null) {
            settings.setDmPolicy(request.dmPolicy());
        }
        if (request.wallPolicy() != null) {
            settings.setWallPolicy(request.wallPolicy());
        }
        if (request.notifyReplies() != null) {
            settings.setNotifyReplies(request.notifyReplies());
        }
        if (request.notifyMentions() != null) {
            settings.setNotifyMentions(request.notifyMentions());
        }
        if (request.notifyLikes() != null) {
            settings.setNotifyLikes(request.notifyLikes());
        }
        if (request.notifyMessages() != null) {
            settings.setNotifyMessages(request.notifyMessages());
        }
        if (request.notifyFollows() != null) {
            settings.setNotifyFollows(request.notifyFollows());
        }
        if (request.signatureEnabled() != null) {
            settings.setSignatureEnabled(request.signatureEnabled());
        }
        if (request.coverStyle() != null) {
            settings.setCoverStyle(request.coverStyle());
        }
        if (request.pauseDays() != null) {
            settings.setQuietUntil(request.pauseDays() == 0 ? null
                    : Instant.now().truncatedTo(ChronoUnit.SECONDS).plus(Duration.ofDays(request.pauseDays())));
        }
        if (request.lang() != null) {
            settings.setLang(request.lang());
        }
        return toDto(settings);
    }

    /** The language the member chose ({@code es}, {@code en}), or null when none is saved. */
    @Transactional(readOnly = true)
    public String langOf(ForumUser user) {
        UserSettings settings = read(user);
        return settings == null ? null : settings.getLang();
    }

    /**
     * The locale the forum writes to this member in (emails): the chosen
     * language, Spanish when none was chosen.
     */
    @Transactional(readOnly = true)
    public Locale localeOf(ForumUser user) {
        String lang = langOf(user);
        return lang == null ? I18nConfig.DEFAULT_LOCALE : Locale.forLanguageTag(lang);
    }

    /**
     * Whether the member is in a wellbeing pause right now. Members who never
     * touched their settings are not.
     */
    @Transactional(readOnly = true)
    public boolean isPaused(ForumUser user) {
        UserSettings settings = read(user);
        return settings != null && settings.isPaused(Instant.now());
    }

    /** End of the wellbeing pause, or null when there is none (expired counts as none). */
    @Transactional(readOnly = true)
    public Instant quietUntilOf(ForumUser user) {
        UserSettings settings = read(user);
        return settings != null && settings.isPaused(Instant.now()) ? settings.getQuietUntil() : null;
    }

    /**
     * The signature shown under this member's messages, honoring the
     * personal toggle.
     */
    @Transactional(readOnly = true)
    public String signatureOf(ForumUser user) {
        if (user == null || user.getSignature() == null || user.getSignature().isBlank()) {
            return null;
        }
        return signatureOf(user, read(user));
    }

    /** Same rule with settings already loaded ({@code null} when the member has none). */
    public static String signatureOf(ForumUser user, UserSettings settings) {
        if (user == null || user.getSignature() == null || user.getSignature().isBlank()) {
            return null;
        }
        return settings == null || settings.isSignatureEnabled() ? user.getSignature() : null;
    }

    /**
     * True when this member allows others to see their presence.
     */
    @Transactional(readOnly = true)
    public boolean isOnlineVisible(ForumUser user) {
        return isOnlineVisible(read(user));
    }

    /** Same rule with settings already loaded ({@code null} when the member has none). */
    public static boolean isOnlineVisible(UserSettings settings) {
        return settings == null || settings.isShowOnline();
    }

    /** Whether others may see the member's birthday (day, month, age); no row means yes. */
    public static boolean isBirthdayVisible(UserSettings settings) {
        return settings == null || settings.isShowBirthday();
    }

    /**
     * The cover style chosen by the member, or the default one.
     */
    @Transactional(readOnly = true)
    public String coverStyleOf(ForumUser user) {
        return coverStyleOf(read(user));
    }

    /** Same rule with settings already loaded ({@code null} when the member has none). */
    public static String coverStyleOf(UserSettings settings) {
        return settings == null ? DEFAULT_COVER : settings.getCoverStyle();
    }

    /**
     * True when the viewer may open a private conversation with the owner.
     */
    @Transactional(readOnly = true)
    public boolean acceptsDirectMessages(ForumUser owner, ForumUser viewer) {
        return accepts(owner, viewer, ownerSettings(owner).getDmPolicy());
    }

    /**
     * True when the viewer may write on the owner's wall.
     */
    @Transactional(readOnly = true)
    public boolean acceptsWallPosts(ForumUser owner, ForumUser viewer) {
        return accepts(owner, viewer, ownerSettings(owner).getWallPolicy());
    }

    /**
     * True when the member turned the viewer away by ignoring them (S-31):
     * the check the policies apply first, for the interactions that have no
     * policy of their own —a comment under somebody's wall post, say.
     */
    @Transactional(readOnly = true)
    public boolean turnsAway(ForumUser member, ForumUser viewer) {
        return !member.getId().equals(viewer.getId())
                && ignores.existsByIgnorerIdAndIgnoredId(member.getId(), viewer.getId());
    }

    private boolean accepts(ForumUser owner, ForumUser viewer, String policy) {
        if (owner.getId().equals(viewer.getId())) {
            return true;
        }
        // Ignoring somebody closes the door whatever the policy says: the
        // answer is the same "does not accept" the policy gives, so the
        // ignored member learns nothing about why.
        if (ignores.existsByIgnorerIdAndIgnoredId(owner.getId(), viewer.getId())) {
            return false;
        }
        return switch (policy) {
            case "NOBODY" -> false;
            case "FOLLOWING" -> followRepository.existsByFollowerIdAndFollowedId(owner.getId(), viewer.getId());
            default -> true;
        };
    }

    private UserSettings ownerSettings(ForumUser owner) {
        UserSettings settings = read(owner);
        return settings == null ? new UserSettings() : settings;
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new com.serenity.forum.common.NotFoundException("Usuario", username));
    }

    private UserSettingsDto toDto(UserSettings settings) {
        return new UserSettingsDto(settings.isShowOnline(), settings.getDmPolicy(), settings.getWallPolicy(),
                settings.isNotifyReplies(), settings.isNotifyMentions(), settings.isNotifyLikes(),
                settings.isNotifyMessages(), settings.isNotifyFollows(), settings.isSignatureEnabled(),
                settings.getCoverStyle(), settings.getQuietUntil(), settings.getLang(), settings.isShowBirthday());
    }
}
