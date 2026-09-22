package com.serenity.forum.tag;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.UserService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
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
    private final ThreadService threadService;
    private final UserService users;

    public TagController(TagService tagService, ThreadService threadService, UserService users) {
        this.tagService = tagService;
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
        tagService.bySlug(slug);
        return threadService.listByTag(slug, page, size);
    }

    /**
     * Renames a tag. Staff only.
     */
    @PutMapping("/tags/{slug}")
    public TagDto rename(@PathVariable String slug, @Valid @RequestBody RenameTagRequest request,
            @AuthenticationPrincipal UserDetails principal) {
        return tagService.rename(slug, request.title(), users.requireUser(principal.getUsername()));
    }
}
