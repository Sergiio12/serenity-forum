package com.serenity.forum.category;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Board browsing endpoints: forum index and board details.
 */
@RestController
@RequestMapping("/api/categories")
public class CategoryController {

    private final CategoryService categoryService;

    public CategoryController(CategoryService categoryService) {
        this.categoryService = categoryService;
    }

    /**
     * Returns the full board tree for the forum index, with the unread state
     * of every node for the current viewer.
     */
    @GetMapping
    public List<CategoryGroupDto> index(@AuthenticationPrincipal UserDetails principal) {
        return categoryService.getCategoryTree(principal == null ? null : principal.getUsername());
    }

    /**
     * Marks the node as read for the member (read marker of the index).
     */
    @PostMapping("/{slug}/visit")
    public void visit(@PathVariable String slug, @AuthenticationPrincipal UserDetails principal) {
        categoryService.visit(slug, principal == null ? null : principal.getUsername());
    }

    /**
     * Marks the node and all its child boards as read for the member:
     * the classic "mark forums read".
     */
    @PostMapping("/{slug}/read")
    public void markRead(@PathVariable String slug, @AuthenticationPrincipal UserDetails principal) {
        categoryService.markRead(slug, principal == null ? null : principal.getUsername());
    }

    /**
     * Marks EVERY board as read for the member in one shot: the global
     * mark-read of the index, one call instead of N. Guests get a no-op.
     */
    @PostMapping("/read-all")
    public Map<String, Integer> markAllRead(@AuthenticationPrincipal UserDetails principal) {
        int boards = categoryService.markAllRead(principal == null ? null : principal.getUsername());
        return Map.of("boards", boards);
    }

    /**
     * Returns one board with its counters and sub-boards.
     */
    @GetMapping("/{slug}")
    public CategoryGroupDto detail(@PathVariable String slug, @AuthenticationPrincipal UserDetails principal) {
        return categoryService.getCategoryDetail(slug, principal == null ? null : principal.getUsername());
    }

    /**
     * Creates a top level category group. Administrator only.
     */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CategoryGroupDto createCategory(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateCategoryRequest request) {
        return categoryService.createCategory(principal.getUsername(), request);
    }

    /**
     * Creates a child board inside a category group. Administrator only.
     */
    @PostMapping("/{parentSlug}/forums")
    @ResponseStatus(HttpStatus.CREATED)
    public CategoryDto createForum(@PathVariable String parentSlug,
            @AuthenticationPrincipal UserDetails principal, @Valid @RequestBody CreateCategoryRequest request) {
        return categoryService.createForum(parentSlug, principal.getUsername(), request);
    }

    /**
     * Updates the name or description of a board. Administrator only.
     */
    @PutMapping("/{slug}")
    public CategoryDto updateCategory(@PathVariable String slug, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody UpdateCategoryRequest request) {
        return categoryService.updateCategory(slug, principal.getUsername(), request);
    }
}
