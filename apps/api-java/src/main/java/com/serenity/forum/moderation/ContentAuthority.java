package com.serenity.forum.moderation;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.security.AuthRejectionAuditor;
import com.serenity.forum.user.ForumUser;
import org.springframework.stereotype.Component;

/**
 * Who may act on content that is not theirs (B-74, closes S-40).
 *
 * <p>Editing or withdrawing somebody else's message, changing the tags or the
 * prefix of somebody else's thread, closing, moving or pinning threads and
 * marking a solution were «the author or the staff» <em>by role</em> until
 * 2.141.0. The granular catalogue (ADR 0039) already had a key for exactly
 * this, {@link PermissionCatalog#POSTS}, so revoking it from a staff account
 * removed the console doors but not the actions themselves, and granting it to
 * a trusted member opened the former without the latter. This component makes
 * the key the single answer: the author always may; anybody else may if
 * {@link PermissionService#has} says so (administrators always, staff by
 * default, members by explicit grant).
 *
 * <p>Reading stays by role on purpose: who sees the quarantine or a withdrawn
 * thread is checked on every page view, where an extra permission lookup per
 * request buys nothing a reader could do with it.
 */
@Component
public class ContentAuthority {

    private final PermissionService permissions;
    private final AuthRejectionAuditor rejections;

    public ContentAuthority(PermissionService permissions, AuthRejectionAuditor rejections) {
        this.permissions = permissions;
        this.rejections = rejections;
    }

    /** True when the member may act on content of others: the {@code moderation.posts} key. */
    public boolean mayModerate(ForumUser user) {
        return permissions.has(user, PermissionCatalog.POSTS);
    }

    /** True for the author of the content and for anybody holding the key. */
    public boolean isAuthorOrModerator(ForumUser author, ForumUser actor) {
        return author.getId().equals(actor.getId()) || mayModerate(actor);
    }

    /**
     * Fails with a 403 (and the refusal in the audit trail, as every other
     * permission check) unless the actor is the author or holds the key.
     *
     * @param message the reason shown to the caller, in the source language
     */
    public void requireAuthorOrModerator(ForumUser author, ForumUser actor, String message) {
        if (!isAuthorOrModerator(author, actor)) {
            rejections.recordPermissionDenied(actor.getUsername(), PermissionCatalog.POSTS);
            throw new ForbiddenException(message);
        }
    }

    /** Requires the key itself, for actions that have no author to fall back on (closing, moving, pinning). */
    public void requireModerator(ForumUser actor) {
        permissions.require(actor, PermissionCatalog.POSTS);
    }
}
