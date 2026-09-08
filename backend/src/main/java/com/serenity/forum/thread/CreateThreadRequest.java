package com.serenity.forum.thread;

import com.serenity.forum.poll.CreatePollRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Payload for opening a new thread: a title, the content of its first
 * message, an optional prefix and tags, and an optional poll.
 */
public record CreateThreadRequest(
        @NotBlank
        @Size(min = 5, max = 150, message = "el título debe tener entre 5 y 150 caracteres")
        String title,

        @NotBlank
        @Size(min = 10, max = 20000, message = "el mensaje debe tener entre 10 y 20000 caracteres")
        String content,

        String prefix,

        List<String> tags,

        boolean sensitiveContent,

        @Valid
        CreatePollRequest poll) {

    /**
     * Convenience constructor for threads without a poll, prefix or tags.
     */
    public CreateThreadRequest(String title, String content) {
        this(title, content, null, null, false, null);
    }

    /**
     * Convenience constructor for threads with prefix and tags but no poll.
     */
    public CreateThreadRequest(String title, String content, String prefix, List<String> tags) {
        this(title, content, prefix, tags, false, null);
    }
}
