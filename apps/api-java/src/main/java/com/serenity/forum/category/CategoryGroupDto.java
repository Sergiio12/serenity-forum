package com.serenity.forum.category;

import java.util.List;

/**
 * A group header board together with its child boards, as rendered on the forum index.
 */
public record CategoryGroupDto(String slug, String name, String description, List<CategoryDto> forums) {
}
