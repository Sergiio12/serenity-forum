package com.serenity.forum.search;

import com.serenity.forum.common.BadRequestException;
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
     * Searches threads, messages and members by keyword, or every content of
     * one member when only the author is given.
     */
    @GetMapping
    public SearchResultsDto search(@RequestParam(value = "q", required = false) String query,
            @RequestParam(value = "author", required = false) String author) {
        if (query == null || query.isBlank()) {
            if (author == null || author.isBlank()) {
                throw new BadRequestException("Indica un texto de búsqueda o un miembro.");
            }
            return searchService.byAuthor(author);
        }
        return searchService.search(query);
    }
}
