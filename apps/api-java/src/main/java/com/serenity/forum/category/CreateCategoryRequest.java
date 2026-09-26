package com.serenity.forum.category;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload for creating a category group or a child board.
 */
public record CreateCategoryRequest(
        @NotBlank
        @Size(max = 80)
        String name,

        @Size(max = 400)
        String description,

        @Size(max = 60)
        String slug) {
}
