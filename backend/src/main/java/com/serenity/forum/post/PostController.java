package com.serenity.forum.post;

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
    private final PostLikeService postLikeService;

    public PostController(PostService postService, PostLikeService postLikeService) {
        this.postService = postService;
        this.postLikeService = postLikeService;
    }

    /**
     * Toggles the caller's like on a message.
     */
    @PostMapping("/{id}/like")
    public LikeResultDto toggleLike(@PathVariable Long id, @AuthenticationPrincipal UserDetails principal) {
        return postLikeService.toggleLike(id, principal.getUsername());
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
