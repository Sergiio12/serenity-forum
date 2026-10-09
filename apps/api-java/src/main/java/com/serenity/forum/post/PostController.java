package com.serenity.forum.post;

import jakarta.validation.constraints.Size;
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

/**
 * Message endpoints: location, reactions, thanks, edition and deletion.
 */
@RestController
@RequestMapping("/api/posts")
public class PostController {

    private final PostService postService;
    private final PostReactionService postReactionService;
    private final PostThanksService postThanksService;
    private final PostReactorsService postReactorsService;
    private final PostRefs postRefs;

    public PostController(PostService postService, PostReactionService postReactionService,
            PostThanksService postThanksService, PostReactorsService postReactorsService, PostRefs postRefs) {
        this.postService = postService;
        this.postReactionService = postReactionService;
        this.postThanksService = postThanksService;
        this.postReactorsService = postReactorsService;
        this.postRefs = postRefs;
    }

    /**
     * Where a message sits in its thread, so a permalink can open the right
     * page. Public like the thread itself; the answer follows the viewer's
     * visibility, and a guest asking for a message of a deleted thread gets the
     * same 404 as the thread.
     */
    @GetMapping("/{id}/location")
    public PostLocationDto locate(@PathVariable("id") String ref, @AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "15") int size) {
        String viewer = principal == null ? null : principal.getUsername();
        return postService.locate(postRefs.idOf(ref), viewer, size);
    }

    /**
     * Who reacted to a message, grouped by reaction kind. Public like the
     * message; a hidden or quarantined message answers 404.
     */
    @GetMapping("/{id}/reactions")
    public ReactorsDto reactors(@PathVariable("id") String ref, @AuthenticationPrincipal UserDetails principal) {
        return postReactorsService.reactors(postRefs.idOf(ref), principal == null ? null : principal.getUsername());
    }

    /**
     * Sets, switches or removes the caller's reaction on a message.
     */
    @PostMapping("/{id}/react")
    public ReactionResultDto react(@PathVariable("id") String ref,
            @AuthenticationPrincipal UserDetails principal, @Valid @RequestBody ReactRequest request) {
        ReactionType type = ReactionType.fromName(request.type());
        return postReactionService.react(postRefs.idOf(ref), principal.getUsername(), type);
    }

    /**
     * Gives or removes an independent thanks. It never changes the caller's
     * reaction or the message's reaction score.
     */
    @PostMapping("/{id}/thank")
    public ThanksResultDto thank(@PathVariable("id") String ref,
            @AuthenticationPrincipal UserDetails principal) {
        return postThanksService.thank(postRefs.idOf(ref), principal.getUsername());
    }

    /**
     * Reaction payload.
     */
    public record ReactRequest(@Size(max = 20) String type) {
    }

    /**
     * Edits a message. Author or staff only.
     */
    @PutMapping("/{id}")
    public PostDto edit(@PathVariable("id") String ref, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody EditPostRequest request) {
        return postService.edit(postRefs.idOf(ref), principal.getUsername(), request);
    }

    /**
     * Deletes a message. Author or staff only.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable("id") String ref, @AuthenticationPrincipal UserDetails principal) {
        postService.delete(postRefs.idOf(ref), principal.getUsername());
    }
}
