package com.serenity.forum.user;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Payload for updating the member settings. Every field is optional; only
 * the present ones are applied, so the page can save tab by tab.
 */
public record UpdateUserSettingsRequest(
        Boolean showOnline,

        @Size(max = 10)
        @Pattern(regexp = "EVERYONE|FOLLOWING|NOBODY", message = "política de mensajes inválida")
        String dmPolicy,

        @Size(max = 10)
        @Pattern(regexp = "EVERYONE|FOLLOWING|NOBODY", message = "política del muro inválida")
        String wallPolicy,

        Boolean notifyReplies,

        Boolean notifyMentions,

        Boolean notifyLikes,

        Boolean notifyMessages,

        Boolean notifyFollows,

        Boolean signatureEnabled,

        @Size(max = 10)
        @Pattern(regexp = "AURORA|EMBER|OCEAN|FOREST|SLATE", message = "estilo de portada inválido")
        String coverStyle,

        /**
         * Wellbeing pause: {@code 1..30} starts (or re-sets) a pause of that
         * many days from now, {@code 0} ends it; null leaves it untouched.
         */
        @Min(value = 0, message = "la pausa no puede ser negativa")
        @Max(value = MAX_PAUSE_DAYS, message = "la pausa dura como mucho 30 días")
        Integer pauseDays,

        /** Language of the interface and the emails; null leaves it untouched. */
        @Pattern(regexp = "es|en", message = "idioma no disponible")
        String lang,
        /** Day/month of birth, age and birthday widget visible to others; null leaves it untouched. */
        Boolean showBirthday) {

    /** Longest pause one request can set; the member can always ask again. */
    public static final int MAX_PAUSE_DAYS = 30;
}
