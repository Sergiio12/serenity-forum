package com.serenity.forum.resource;

import com.serenity.forum.common.PageResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** REST surface for resources pinned to a forum board. */
@RestController
@RequestMapping("/api/categories/{categorySlug}/resources")
public class ForumResourceController {

    private static final String DEFAULT_SIZE = "20";

    private final ForumResourceService resourceService;

    public ForumResourceController(ForumResourceService resourceService) {
        this.resourceService = resourceService;
    }

    /** Lists resources publicly, ordered by their maintained position. */
    @GetMapping
    public PageResponse<ForumResourceDto> list(@PathVariable String categorySlug,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = DEFAULT_SIZE) int size) {
        return resourceService.list(categorySlug, page, size);
    }

    /** Reads one resource by its stable public reference. */
    @GetMapping("/{ref}")
    public ForumResourceDto get(@PathVariable String categorySlug, @PathVariable String ref) {
        return resourceService.get(categorySlug, ref);
    }

    /** Publishes a resource; only STAFF and ADMIN may edit the wiki. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ForumResourceDto create(@PathVariable String categorySlug,
            @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateForumResourceRequest request) {
        return resourceService.create(categorySlug, principal == null ? null : principal.getUsername(), request);
    }

    /** Updates a resource without allowing it to change board. */
    @PutMapping("/{ref}")
    public ForumResourceDto update(@PathVariable String categorySlug, @PathVariable String ref,
            @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody UpdateForumResourceRequest request) {
        return resourceService.update(categorySlug, ref, principal == null ? null : principal.getUsername(), request);
    }

    /** Soft-deletes a resource and keeps its audit trail. */
    @DeleteMapping("/{ref}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String categorySlug, @PathVariable String ref,
            @AuthenticationPrincipal UserDetails principal) {
        resourceService.delete(categorySlug, ref, principal == null ? null : principal.getUsername());
    }
}
