package com.serenity.forum.user;

import java.time.Instant;

/**
 * Full shape of the member settings returned to the settings page.
 */
public record UserSettingsDto(boolean showOnline, String dmPolicy, String wallPolicy, boolean notifyReplies,
        boolean notifyMentions, boolean notifyLikes, boolean notifyMessages, boolean notifyFollows,
        boolean signatureEnabled, String coverStyle, Instant quietUntil, String lang, boolean showBirthday) {
}
