package com.serenity.forum.presence;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Heartbeat payload: which section of the forum the member is viewing right
 * now, shown as "viewing …" on their profile and the online widgets.
 */
public record PingRequest(
        @NotBlank(message = "la sección no puede estar vacía")
        @Size(max = 80, message = "la sección no puede superar los 80 caracteres")
        @Pattern(regexp = "[\\p{L}\\p{M}\\p{N} ,:;.«»·'’()/-]+",
                message = "la sección solo admite texto llano")
        String section) {
}
