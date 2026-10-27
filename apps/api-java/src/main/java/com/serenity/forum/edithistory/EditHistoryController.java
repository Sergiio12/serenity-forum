package com.serenity.forum.edithistory;

import com.serenity.forum.post.EditPostRequest;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostService;
import com.serenity.forum.user.UserService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Edit history endpoints: read the revisions of a message and restore one.
 */
@RestController
@RequestMapping("/api/posts/{postId}/edit-history")
public class EditHistoryController {

    private final EditHistoryService editHistory;
    private final PostService postService;
    private final UserService users;

    public EditHistoryController(EditHistoryService editHistory, PostService postService, UserService users) {
        this.editHistory = editHistory;
        this.postService = postService;
        this.users = users;
    }

    /**
     * The revisions of a message, newest first. Only its author or the staff.
     */
    @GetMapping
    public List<EditHistoryDto> revisions(@PathVariable long postId,
            @AuthenticationPrincipal UserDetails principal) {
        return editHistory.revisionsOf(postId, users.requireUser(principal.getUsername()));
    }

    /**
     * Restores one revision of the message. Only its author or the staff.
     */
    @PostMapping("/{revisionId}/restore")
    public PostDto restore(@PathVariable long postId, @PathVariable long revisionId,
            @AuthenticationPrincipal UserDetails principal) {
        var restorer = users.requireUser(principal.getUsername());
        String content = editHistory.revisionContent(postId, revisionId, restorer);
        return postService.edit(postId, principal.getUsername(),
                new EditPostRequest(content, EditHistoryService.RESTORE_REASON));
    }
}
