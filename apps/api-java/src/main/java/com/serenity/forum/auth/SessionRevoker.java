package com.serenity.forum.auth;

import com.serenity.forum.notification.NotificationStreamService;
import com.serenity.forum.user.ForumUser;
import org.springframework.stereotype.Component;

/**
 * Invalidates every session of an account in one move (S-37). Bumping the
 * token version makes the next request of every old token anonymous, but a
 * live notification channel already open does not send requests: it would
 * keep receiving the member's notifications until the tab closed. Whoever
 * revokes —a password change, «close every session», a reset link, an
 * administrator resetting the second factor— closes those channels too.
 * The caller saves the entity; this only decides what revoking means.
 */
@Component
public class SessionRevoker {

    private final NotificationStreamService streams;

    public SessionRevoker(NotificationStreamService streams) {
        this.streams = streams;
    }

    /** Old tokens stop counting and the open live channels of the account are closed. */
    public void revokeAll(ForumUser user) {
        user.setTokenVersion(user.getTokenVersion() + 1);
        streams.disconnect(user.getUsername());
    }
}
