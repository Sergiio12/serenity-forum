package com.serenity.forum.profilepost;

import com.serenity.forum.security.PostingRateGuard;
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

/**
 * Profile wall endpoints: public reading plus authenticated writes, likes and
 * moderated deletions.
 */
@RestController
@RequestMapping("/api")
public class ProfilePostController {

    private final ProfilePostService profilePostService;
    private final ProfileWallRefs wallRefs;
    private final PostingRateGuard flood;

    public ProfilePostController(ProfilePostService profilePostService, ProfileWallRefs wallRefs,
            PostingRateGuard flood) {
        this.profilePostService = profilePostService;
        this.wallRefs = wallRefs;
        this.flood = flood;
    }

    /**
     * Lists the wall of a member. Public.
     */
    @GetMapping("/members/{username}/wall")
    public PageResponse<ProfilePostDto> wall(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "10") int size) {
        String viewer = principal == null ? null : principal.getUsername();
        return profilePostService.list(username, viewer, page, size);
    }

    /**
     * Writes on the wall of a member.
     */
    @PostMapping("/members/{username}/wall")
    @ResponseStatus(HttpStatus.CREATED)
    public ProfilePostDto write(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateProfilePostRequest request) {
        flood.checkWall(principal.getUsername());
        return profilePostService.write(username, principal.getUsername(), request);
    }

    /**
     * Edits a profile wall post (its author or a content moderator).
     */
    @PutMapping("/profile-posts/{id}")
    public ProfilePostDto edit(@PathVariable("id") String ref,
            @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody UpdateProfilePostRequest request) {
        return profilePostService.edit(wallRefs.postIdOf(ref), principal.getUsername(), request);
    }

    /**
     * Comments on a profile wall post.
     */
    @PostMapping("/profile-posts/{id}/comments")
    @ResponseStatus(HttpStatus.CREATED)
    public ProfilePostDto comment(@PathVariable("id") String ref,
            @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateProfileCommentRequest request) {
        flood.checkWall(principal.getUsername());
        return profilePostService.comment(wallRefs.postIdOf(ref), principal.getUsername(), request);
    }

    /**
     * Toggles the like of the logged-in member on a profile post comment.
     */
    @PostMapping("/profile-posts/comments/{commentId}/like")
    public ProfilePostCommentDto likeComment(@PathVariable("commentId") String commentRef,
            @AuthenticationPrincipal UserDetails principal) {
        flood.checkSocial(principal.getUsername());
        return profilePostService.toggleCommentLike(wallRefs.commentIdOf(commentRef),
                principal.getUsername());
    }

    /**
     * Toggles the like of the logged-in member on a profile post.
     */
    @PostMapping("/profile-posts/{id}/like")
    public ProfilePostDto like(@PathVariable("id") String ref,
            @AuthenticationPrincipal UserDetails principal) {
        flood.checkSocial(principal.getUsername());
        return profilePostService.toggleLike(wallRefs.postIdOf(ref), principal.getUsername());
    }

    /**
     * Removes a profile post: its author, wall owner or a content moderator.
     */
    @DeleteMapping("/profile-posts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable("id") String ref, @AuthenticationPrincipal UserDetails principal) {
        profilePostService.delete(wallRefs.postIdOf(ref), principal.getUsername());
    }
}
