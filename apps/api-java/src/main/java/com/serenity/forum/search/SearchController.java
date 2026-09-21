package com.serenity.forum.search;

import com.serenity.forum.common.BadRequestException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Search endpoint.
 */
@RestController
@RequestMapping("/api/search")
public class SearchController {

    private final SearchService searchService;

    public SearchController(SearchService searchService) {
        this.searchService = searchService;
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
     * member's content when both arrive together.
     */
    @GetMapping
    public SearchResultsDto search(@RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "author", required = false) String author,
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
        return searchService.search(query, viewer);
    }
}
