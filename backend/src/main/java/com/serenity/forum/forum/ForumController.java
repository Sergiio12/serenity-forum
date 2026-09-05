package com.serenity.forum.forum;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Board browsing endpoints: forum index and board details.
 */
@RestController
@RequestMapping("/api/categories")
public class ForumController {

    private final ForumService forumService;

    public ForumController(ForumService forumService) {
        this.forumService = forumService;
    }

    /**
     * Returns the full board tree for the forum index.
     */
    @GetMapping
    public List<CategoryGroupDto> index() {
        return forumService.getCategoryTree();
    }

    /**
     * Returns one board with its counters and sub-boards.
     */
    @GetMapping("/{slug}")
    public CategoryGroupDto detail(@PathVariable String slug) {
        return forumService.getCategoryDetail(slug);
    }
}
