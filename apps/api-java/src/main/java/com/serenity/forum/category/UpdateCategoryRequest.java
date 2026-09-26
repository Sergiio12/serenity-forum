package com.serenity.forum.category;

import jakarta.validation.constraints.Size;

/**
 * Payload for renaming a board or changing its description.
 */
public record UpdateCategoryRequest(
        @Size(max = 80)
        String name,

        @Size(max = 400)
        String description) {
}
