package com.serenity.forum.notification;

/**
 * Kinds of in-app notification shown in the header bell.
 */
public enum NotificationType {
    REPLY,
    LIKE,
    THANK,
    MESSAGE,
    PROFILE_POST,
    PROFILE_REPLY,
    THREAD_MODERATED,
    SANCTION,
    SANCTION_LIFTED,
    ROLE_CHANGE,
    REPORT_CLOSED,
    APPEAL_FILED,
    APPEAL_RESOLVED,
    MENTION,
    FOLLOW,
    WARNING,
    SOLUTION,
    /** A new thread wears a tag the member watches. */
    TAG_THREAD,
    /** Staff only: a member may need support; the queue has the details. */
    SAFETY_SIGNAL,
    /** Something changed in the account's own security (second factor reset); never muted by settings. */
    SECURITY;

    /**
     * Notifications about people and conversation —what a wellbeing pause
     * silences—, as opposed to safety and moderation notices, which are
     * never held back.
     */
    public boolean isSocial() {
        return switch (this) {
            case REPLY, LIKE, THANK, MESSAGE, PROFILE_POST, PROFILE_REPLY, MENTION, FOLLOW, SOLUTION,
                 TAG_THREAD -> true;
            default -> false;
        };
    }

    /**
     * Notices the team signs as a whole (S-36): the member reads the verdict,
     * the sanction or the warning, never who typed it —the moderation log
     * keeps that for the staff—, and no «ignore» can hold them back. The
     * staff-facing ones (a signal, an appeal to review) are not here: their
     * actor is the member concerned, which is the point.
     */
    public boolean fromTheTeam() {
        return switch (this) {
            case THREAD_MODERATED, SANCTION, SANCTION_LIFTED, ROLE_CHANGE, REPORT_CLOSED, APPEAL_RESOLVED,
                 WARNING, SECURITY -> true;
            default -> false;
        };
    }
}
