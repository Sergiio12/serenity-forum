package com.serenity.forum.tag;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Canonical destination of a staff tag merge. */
public record MergeTagRequest(
        @NotBlank
        @Size(min = 2, max = 60, message = "la etiqueta destino debe tener entre 2 y 60 caracteres")
        String target) {
}
