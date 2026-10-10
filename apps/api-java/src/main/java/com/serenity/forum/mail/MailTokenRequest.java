package com.serenity.forum.mail;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The token carried by a link in a mail, posted back by the web client. */
public record MailTokenRequest(@NotBlank @Size(max = 512) String token) {
}
