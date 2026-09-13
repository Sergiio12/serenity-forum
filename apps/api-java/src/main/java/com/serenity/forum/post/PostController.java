package com.serenity.forum.post;

import jakarta.validation.constraints.Size;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Message endpoints: likes, edition and deletion.
 */
@RestController
@RequestMapping("/api/posts")
public class PostController {

    private final PostService postService;
    private final PostReactionService postReactionService;

    public PostController(PostService postService, PostReactionService postReactionService) {
        this.postService = postService;
        this.postReactionService = postReactionService;
    }

    /**
     * Sets, switches or removes the caller's reaction on a message.
     */
    @PostMapping("/{id}/react")
    public ReactionResultDto react(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ReactRequest request) {
        ReactionType type = ReactionType.fromName(request.type());
        return postReactionService.react(id, principal.getUsername(), type);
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
    public PostDto edit(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody EditPostRequest request) {
        return postService.edit(id, principal.getUsername(), request);
    }

    /**
     * Deletes a message. Author or staff only.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal) {
        postService.delete(id, principal.getUsername());
    }
}
