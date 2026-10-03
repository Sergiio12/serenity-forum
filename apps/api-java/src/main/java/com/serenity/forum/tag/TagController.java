package com.serenity.forum.tag;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.UserService;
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

import java.util.List;

/**
 * Tag endpoints: the popular-tags cloud, autocomplete, tag pages and the
 * staff rename action.
 */
@RestController
@RequestMapping("/api")
public class TagController {

    private static final String DEFAULT_CLOUD_SIZE = "24";
    private static final String DEFAULT_SUGGESTION_SIZE = "8";
    private static final String DEFAULT_PAGE_SIZE = "15";

    private final TagService tagService;
    private final TagWatchService tagWatches;
    private final ThreadService threadService;
    private final UserService users;

    public TagController(TagService tagService, TagWatchService tagWatches, ThreadService threadService,
            UserService users) {
        this.tagService = tagService;
        this.tagWatches = tagWatches;
        this.threadService = threadService;
        this.users = users;
    }

    /**
     * The most used tags, for the cloud and the sidebar widget.
     */
    @GetMapping("/tags")
    public List<TagDto> cloud(@RequestParam(defaultValue = DEFAULT_CLOUD_SIZE) int limit) {
        return tagService.cloud(limit);
    }

    /**
     * Suggests tags for autocomplete while typing.
     */
    @GetMapping("/tags/search")
    public List<TagDto> search(@RequestParam(required = false) String q,
            @RequestParam(defaultValue = DEFAULT_SUGGESTION_SIZE) int limit) {
        return tagService.search(q, limit);
    }

    /**
     * One tag by its slug.
     */
    @GetMapping("/tags/{slug}")
    public TagDto bySlug(@PathVariable String slug) {
        return tagService.bySlug(slug);
    }

    /**
     * One page of threads wearing a tag. An unknown tag is a 404, like its
     * card: an empty page would not let the client tell "unused tag" from
     * "no such tag".
     */
    @GetMapping("/tags/{slug}/threads")
    public PageResponse<ThreadListItemDto> threadsByTag(@PathVariable String slug,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = DEFAULT_PAGE_SIZE) int size) {
        String canonicalSlug = tagService.canonicalSlug(slug);
        return threadService.listByTag(canonicalSlug, page, size);
    }

    /**
     * The tags the caller watches, alphabetically.
     */
    @GetMapping("/tags/watched")
    public List<WatchedTagDto> watched(@AuthenticationPrincipal UserDetails principal) {
        return tagWatches.watchedBy(users.requireUser(principal.getUsername()));
    }

    /**
     * Whether the caller watches a tag and how many members do. Public: the
     * count shows on the tag page for visitors too.
     */
    @GetMapping("/tags/{slug}/watch")
    public TagWatchStateDto watchState(@PathVariable String slug, @AuthenticationPrincipal UserDetails principal) {
        return tagWatches.stateOf(slug, principal == null ? null : users.requireUser(principal.getUsername()));
    }

    /**
     * Starts watching a tag: new threads wearing it ring the caller's bell.
     */
    @PostMapping("/tags/{slug}/watch")
    public TagWatchStateDto watch(@PathVariable String slug, @AuthenticationPrincipal UserDetails principal) {
        return tagWatches.watch(slug, users.requireUser(principal.getUsername()));
    }

    /**
     * Stops watching a tag.
     */
    @DeleteMapping("/tags/{slug}/watch")
    public TagWatchStateDto unwatch(@PathVariable String slug, @AuthenticationPrincipal UserDetails principal) {
        return tagWatches.unwatch(slug, users.requireUser(principal.getUsername()));
    }

    /**
     * Renames a tag. Staff only.
     */
    @PutMapping("/tags/{slug}")
    public TagDto rename(@PathVariable String slug, @Valid @RequestBody RenameTagRequest request,
            @AuthenticationPrincipal UserDetails principal) {
        return tagService.rename(slug, request.title(), users.requireUser(principal.getUsername()));
    }

    /** Staff catalogue of canonical tags and their aliases. */
    @GetMapping("/admin/tags")
    public List<TagManagementDto> managed(@RequestParam(required = false) String q,
            @AuthenticationPrincipal UserDetails principal) {
        return tagService.managed(q, users.requireUser(principal.getUsername()));
    }

    /** Adds a synonym; its slug is normalized server-side. */
    @PostMapping("/admin/tags/{slug}/aliases")
    @ResponseStatus(HttpStatus.CREATED)
    public TagManagementDto addAlias(@PathVariable String slug, @Valid @RequestBody AddTagAliasRequest request,
            @AuthenticationPrincipal UserDetails principal) {
        return tagService.addAlias(slug, request.alias(), users.requireUser(principal.getUsername()));
    }

    /** Removes a synonym without altering the canonical tag. */
    @DeleteMapping("/admin/tags/{slug}/aliases/{aliasSlug}")
    public TagManagementDto removeAlias(@PathVariable String slug, @PathVariable String aliasSlug,
            @AuthenticationPrincipal UserDetails principal) {
        return tagService.removeAlias(slug, aliasSlug, users.requireUser(principal.getUsername()));
    }

    /** Merges one canonical tag into another while preserving the old slug. */
    @PostMapping("/admin/tags/{slug}/merge")
    public TagManagementDto merge(@PathVariable String slug, @Valid @RequestBody MergeTagRequest request,
            @AuthenticationPrincipal UserDetails principal) {
        return tagService.merge(slug, request.target(), users.requireUser(principal.getUsername()));
    }
}
