package com.serenity.forum.moderation;

import org.springframework.stereotype.Component;

/**
 * Groups the staff-facing use-case services used by the moderation API.
 *
 * @param bans       timed bans and their history
 * @param appeals    ban appeals
 * @param isolations profile isolation pairs
 * @param warnings   formal warnings with points
 */
@Component
public record StaffTools(BanService bans, AppealService appeals, IsolationService isolations,
        WarningService warnings) {
}
