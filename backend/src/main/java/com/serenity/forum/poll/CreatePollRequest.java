package com.serenity.forum.poll;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Payload for attaching a poll to a newly created thread.
 */
public record CreatePollRequest(
        @NotBlank
        @Size(min = 3, max = 200, message = "la pregunta debe tener entre 3 y 200 caracteres")
        String question,

        @Size(min = 2, max = 10, message = "la encuesta necesita entre 2 y 10 opciones")
        List<@NotBlank @Size(max = 120, message = "cada opción puede tener hasta 120 caracteres") String>
                options) {
}
