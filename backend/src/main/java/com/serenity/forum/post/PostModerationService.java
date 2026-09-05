package com.serenity.forum.post;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Staff tools over single messages: pinning (anclar) stays out of the regular
 * post flow so the audit trail is centralised in the moderation log.
 */
@Service
public class PostModerationService {

    private final PostRepository postRepository;
    private final PermissionService permissionService;
    private final ModerationService moderationService;

    public PostModerationService(PostRepository postRepository, PermissionService permissionService,
            ModerationService moderationService) {
        this.postRepository = postRepository;
        this.permissionService = permissionService;
        this.moderationService = moderationService;
    }

    /**
     * Toggles the pinned flag of a message; pinned posts lead the thread.
     */
    @Transactional
    public PinResultDto togglePin(long postId, String moderatorUsername) {
        permissionService.require(moderatorUsername, PermissionCatalog.POSTS);
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        boolean pinned = !post.isPinned();
        post.setPinned(pinned);
        post.setPinnedAt(pinned ? Instant.now() : null);
        postRepository.save(post);
        moderationService.log(moderatorUsername, ModAction.PIN_POST, "MENSAJE", "Mensaje #" + postId,
                (pinned ? "Fijado" : "Dejado de fijar") + " en «" + post.getThread().getTitle() + "»");
        return new PinResultDto(postId, pinned);
    }
}
