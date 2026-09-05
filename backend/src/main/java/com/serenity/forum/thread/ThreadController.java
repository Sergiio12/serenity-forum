package com.serenity.forum.thread;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.watch.WatchService;
import jakarta.validation.Valid;
import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Thread endpoints: board listings, thread reading, replies, watching and moderation.
 */
@RestController
@RequestMapping("/api")
public class ThreadController {

    private static final String DEFAULT_SIZE = "15";

    private final ThreadService threadService;
    private final WatchService watchService;

    public ThreadController(ThreadService threadService, WatchService watchService) {
        this.threadService = threadService;
        this.watchService = watchService;
    }

    /**
     * Lists the threads of a board.
     */
    @GetMapping("/categories/{slug}/threads")
    public PageResponse<ThreadListItemDto> listByCategory(@PathVariable String slug,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = DEFAULT_SIZE) int size) {
        return threadService.listByCategory(slug, page, size);
    }

    /**
     * Opens a new thread in a board.
     */
    @PostMapping("/categories/{slug}/threads")
    public ResponseEntity<ThreadDetailDto> create(@PathVariable String slug,
            @AuthenticationPrincipal UserDetails principal, @Valid @RequestBody CreateThreadRequest request) {
        ThreadDetailDto created = threadService.create(slug, principal.getUsername(), request);
        URI location = URI.create("/api/threads/" + created.id());
        return ResponseEntity.status(HttpStatus.CREATED).location(location).body(created);
    }

    /**
     * Renders a thread with one page of its messages.
     */
    @GetMapping("/threads/{id}")
    public ThreadDetailDto get(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = DEFAULT_SIZE) int size) {
        String viewer = principal == null ? null : principal.getUsername();
        return threadService.get(id, viewer, page, size);
    }

    /**
     * Replies to a thread.
     */
    @PostMapping("/threads/{id}/posts")
    @ResponseStatus(HttpStatus.CREATED)
    public PostDto reply(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ReplyRequest request) {
        return threadService.reply(id, principal.getUsername(), request);
    }

    /**
     * Applies a moderation action (fix or close) over a thread. Staff only.
     */
    @PostMapping("/threads/{id}/moderate")
    public ThreadListItemDto moderate(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ModerateThreadRequest request) {
        return threadService.moderate(id, principal.getUsername(), request);
    }

    /**
     * Toggles the caller's watch over a thread.
     */
    @PostMapping("/threads/{id}/watch")
    public WatchResultDto toggleWatch(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal) {
        ForumThread thread = threadService.requireThread(id);
        ForumUser user = watchService.requireUser(principal.getUsername());
        return new WatchResultDto(watchService.toggle(thread, user));
    }

    /**
     * Response of the watch toggle.
     */
    public record WatchResultDto(boolean watching) {
    }
}
