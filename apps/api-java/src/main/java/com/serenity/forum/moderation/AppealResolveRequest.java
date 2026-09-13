package com.serenity.forum.moderation;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Payload for resolving an appeal: accept it (lifting the ban) or reject it.
 */
public record AppealResolveRequest(
        @NotNull
        Boolean accept,

        @Size(max = 400)
        String note) {
}
