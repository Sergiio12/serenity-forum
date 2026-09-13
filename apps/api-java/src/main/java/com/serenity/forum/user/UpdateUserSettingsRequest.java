package com.serenity.forum.user;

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
        String coverStyle) {
}
