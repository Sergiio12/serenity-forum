package com.serenity.forum.resource;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Fields accepted when staff edits a resource page. */
public record UpdateForumResourceRequest(
        @NotBlank @Size(max = 150) String title,
        @NotBlank @Size(max = 400) String summary,
        @NotBlank @Size(max = 12000) String body,
        @Size(max = 500) String externalUrl) {
}
