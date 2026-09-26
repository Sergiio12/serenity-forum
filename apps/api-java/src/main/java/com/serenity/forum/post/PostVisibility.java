package com.serenity.forum.post;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;

/**
 * The one rule every message endpoint applies before answering: a message
 * of a hidden thread, or a message still in the quarantine, does not exist
 * for anybody but the staff (and, in the quarantine, its own author).
 */
final class PostVisibility {

    private PostVisibility() {
    }

    /** Throws the same 404 the thread page gives when the viewer may not see the message. */
    static void require(Post post, ForumUser viewer) {
        boolean staff = viewer != null && (viewer.isStaff() || viewer.isAdmin());
        if (post.getThread().isDeleted() && !staff) {
            throw new NotFoundException("Mensaje", post.getId());
        }
        boolean own = viewer != null && post.getAuthor().getId().equals(viewer.getId());
        if (post.isQuarantined() && !staff && !own) {
            throw new NotFoundException("Mensaje", post.getId());
        }
    }
}
