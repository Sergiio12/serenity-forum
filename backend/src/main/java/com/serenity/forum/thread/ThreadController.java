package com.serenity.forum.thread;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.poll.PollDto;
import com.serenity.forum.poll.PollService;
import com.serenity.forum.poll.PollVoteRequest;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.prefix.PrefixDto;
import com.serenity.forum.tag.TagDto;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.bookmark.BookmarkService;
import com.serenity.forum.watch.WatchService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import com.serenity.forum.common.BadRequestException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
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
    private final ThreadAdminService threadAdminService;
    private final WatchService watchService;
    private final PollService pollService;
    private final BookmarkService bookmarkService;
    private final com.serenity.forum.post.PostModerationService postModerationService;

    public ThreadController(ThreadService threadService, ThreadAdminService threadAdminService,
            WatchService watchService, PollService pollService, BookmarkService bookmarkService,
            com.serenity.forum.post.PostModerationService postModerationService) {
        this.threadService = threadService;
        this.threadAdminService = threadAdminService;
        this.watchService = watchService;
        this.pollService = pollService;
        this.bookmarkService = bookmarkService;
        this.postModerationService = postModerationService;
    }

    /**
     * Lists the threads of a board.
     */
    @GetMapping("/categories/{slug}/threads")
    public PageResponse<ThreadListItemDto> listByCategory(@PathVariable String slug,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = DEFAULT_SIZE) int size,
            @RequestParam(defaultValue = "last") String sort,
            @RequestParam(required = false) String prefix) {
        return threadService.listByCategory(slug, page, size, sort, prefix);
    }

    /**
     * The most active threads of the last seven days, for the trending widget.
     */
    @GetMapping("/threads/trending")
    public java.util.List<ThreadListItemDto> trending() {
        return threadService.trending(8);
    }

    /**
     * Marks the best answer of a thread (thread author or staff).
     */
    @PostMapping("/threads/{id}/best-answer/{postId}")
    public BestAnswerDto setBestAnswer(@PathVariable long id, @PathVariable long postId,
            @AuthenticationPrincipal UserDetails principal) {
        return postModerationService.setBestAnswer(id, postId, principal.getUsername());
    }

    /**
     * Clears the best answer of a thread.
     */
    @DeleteMapping("/threads/{id}/best-answer")
    public BestAnswerDto clearBestAnswer(@PathVariable long id,
            @AuthenticationPrincipal UserDetails principal) {
        return postModerationService.clearBestAnswer(id, principal.getUsername());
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
    /**
     * Public "similar threads" block for the thread page: same tags first,
     * then the latest threads of the same board.
     */
    @GetMapping("/threads/{id}/similar")
    public java.util.List<ThreadListItemDto> similar(@PathVariable Long id,
            @RequestParam(defaultValue = "5") int limit) {
        if (limit < 1 || limit > 10) {
            throw new BadRequestException("El límite debe estar entre 1 y 10.");
        }
        return threadService.similar(id, limit);
    }

    @GetMapping("/threads/{id}")
    public ThreadDetailDto get(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = DEFAULT_SIZE) int size) {
        String viewer = principal == null ? null : principal.getUsername();
        ThreadDetailDto detail = threadService.get(id, viewer, page, size);
        return detail.withBookmarked(bookmarkService.isBookmarked(id, viewer));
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
     * Replaces the tags of a thread. Only its author or the staff.
     */
    @PutMapping("/threads/{id}/tags")
    public java.util.List<TagDto> setTags(@PathVariable Long id,
            @AuthenticationPrincipal UserDetails principal, @Valid @RequestBody SetTagsRequest request) {
        return threadService.setTags(id, principal.getUsername(), request.tags());
    }

    /**
     * Sets or clears the prefix of a thread. Only its author or the staff.
     */
    @PutMapping("/threads/{id}/prefix")
    public PrefixDto setPrefix(@PathVariable Long id,
            @AuthenticationPrincipal UserDetails principal, @Valid @RequestBody SetPrefixRequest request) {
        return threadService.setPrefix(id, principal.getUsername(), request.prefix());
    }

    /**
     * Applies a moderation action (fix or close) over a thread. Staff only.
     */
    @PostMapping("/threads/{id}/moderate")
    public ThreadListItemDto moderate(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ModerateThreadRequest request) {
        return threadAdminService.moderate(id, principal.getUsername(), request);
    }

    /**
     * Renames a thread. Staff only.
     */
    @PostMapping("/threads/{id}/rename")
    public ThreadDetailDto rename(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody RenameThreadRequest request) {
        return threadAdminService.rename(id, principal.getUsername(), request.title());
    }

    /**
     * Moves a thread to another board. Staff only.
     */
    @PostMapping("/threads/{id}/move")
    public ThreadDetailDto move(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody MoveThreadRequest request) {
        return threadAdminService.move(id, principal.getUsername(), request.categorySlug());
    }

    /**
     * Soft deletes a thread (hidden for members, restorable). Staff only.
     */
    @DeleteMapping("/threads/{id}")
    public ThreadListItemDto delete(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @RequestBody(required = false) DeleteThreadRequest request) {
        String reason = request == null ? null : request.reason();
        return threadAdminService.softDelete(id, principal.getUsername(), reason);
    }

    /**
     * Restores a soft deleted thread. Staff only.
     */
    @PostMapping("/threads/{id}/restore")
    public ThreadListItemDto restore(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal) {
        return threadAdminService.restore(id, principal.getUsername());
    }

    /**
     * Casts or changes the caller's vote on the thread poll.
     */
    @PostMapping("/threads/{id}/poll/vote")
    public PollDto vote(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody PollVoteRequest request) {
        return pollService.vote(id, principal.getUsername(), request.optionId());
    }

    /**
     * Closes the thread poll. Thread author or staff only.
     */
    @PostMapping("/threads/{id}/poll/close")
    public PollDto closePoll(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal) {
        return pollService.close(id, principal.getUsername());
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
     * Toggles the caller's bookmark over a thread.
     */
    @PostMapping("/threads/{id}/bookmark")
    public BookmarkResultDto toggleBookmark(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal) {
        return new BookmarkResultDto(bookmarkService.toggle(id, principal.getUsername()));
    }

    /**
     * Response of the bookmark toggle.
     */
    public record BookmarkResultDto(boolean bookmarked) {
    }

    /**
     * Response of the watch toggle.
     */
    public record WatchResultDto(boolean watching) {
    }

    /**
     * Payload for renaming a thread.
     */
    public record RenameThreadRequest(@NotBlank @Size(max = 150) String title) {
    }

    /**
     * Payload for moving a thread between boards.
     */
    public record MoveThreadRequest(@NotBlank String categorySlug) {
    }

    /**
     * Optional payload explaining a thread removal.
     */
    public record DeleteThreadRequest(String reason) {
    }
}
