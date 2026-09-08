package com.serenity.forum.conversation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Payload for starting a private conversation: subject, recipients and opening message.
 */
public record CreateConversationRequest(
        @NotBlank(message = "el asunto no puede estar vacío")
        @Size(min = 3, max = 150, message = "el asunto debe tener entre 3 y 150 caracteres")
        String title,

        @NotNull(message = "indica al menos un destinatario")
        @Size(min = 1, max = 5, message = "la conversación admite entre 1 y 5 destinatarios")
        List<@NotBlank(message = "los destinatarios no pueden estar vacíos") String> recipients,

        @NotBlank(message = "el mensaje no puede estar vacío")
        @Size(max = 5000, message = "el mensaje no puede superar los 5000 caracteres")
        String message) {
}
