package com.serenity.forum.thread;

import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Payload for replacing the tags of a thread.
 */
public record SetTagsRequest(List<@Size(max = 30, message = "cada etiqueta admite hasta 30 caracteres")
        String> tags) {
}
