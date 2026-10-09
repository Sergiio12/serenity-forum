package com.serenity.forum.tag;

import java.util.List;

/** Staff view of a canonical tag and the slugs that resolve to it. */
public record TagManagementDto(String slug, String title, long useCount, List<String> aliases) {
}
