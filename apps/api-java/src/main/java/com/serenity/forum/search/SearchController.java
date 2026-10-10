package com.serenity.forum.search;

import com.serenity.forum.category.Category;
import com.serenity.forum.category.CategoryRepository;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

/**
 * Search endpoint.
 */
@RestController
@RequestMapping("/api/search")
public class SearchController {

    private final SearchService searchService;
    private final CategoryRepository categories;

    public SearchController(SearchService searchService, CategoryRepository categories) {
        this.searchService = searchService;
        this.categories = categories;
    }

    /**
     * Live results for the header search dropdown.
     */
    @GetMapping("/quick")
    public QuickResultsDto quick(@RequestParam(value = "q", required = false) String query) {
        return searchService.quick(query);
    }

    /**
     * Searches threads, messages and members by keyword, every content of one
     * member when only the author is given, or the keyword scoped to one
     * member's content when both arrive together. The keyword search also
     * takes the advanced filters: {@code category} (forum slug),
     * {@code since} (day|week|month|year), {@code in} (all|titles) and
     * {@code order} (relevance|newest|oldest|replies); an unknown value is a 400 and an
     * unknown forum a 404, never a silently widened search.
     */
    @GetMapping
    public SearchResultsDto search(@RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "author", required = false) String author,
            @RequestParam(value = "category", required = false) String category,
            @RequestParam(value = "since", required = false) String since,
            @RequestParam(value = "in", required = false) String in,
            @RequestParam(value = "order", required = false) String order,
            @AuthenticationPrincipal UserDetails principal) {
        String viewer = principal == null ? null : principal.getUsername();
        if (query == null || query.isBlank()) {
            if (author == null || author.isBlank()) {
                throw new BadRequestException("Indica un texto de búsqueda o un miembro.");
            }
            return searchService.byAuthor(author, viewer);
        }
        if (author != null && !author.isBlank()) {
            return searchService.searchByAuthor(query, author, viewer);
        }
        SearchFilters filters = SearchFilters.parse(category, since, in, order, Instant.now());
        if (filters.categorySlug() != null) {
            filters = filters.withCategoryId(categories.findBySlug(filters.categorySlug())
                    .map(Category::getId)
                    .orElseThrow(() -> new NotFoundException("Foro", category.trim())));
        }
        return searchService.search(query, viewer, filters);
    }
}
