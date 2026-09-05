package com.serenity.forum.conversation;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for replying inside an existing conversation.
 */
public record ConversationMessageRequest(
        @NotBlank(message = "el mensaje no puede estar vacío")
        @Size(max = 5000, message = "el mensaje no puede superar los 5000 caracteres")
        String body) {
}
