package com.serenity.forum.moderation;

/**
 * Catalogue of auditable staff actions stored in the moderation log.
 */
public enum ModAction {
    BAN,
    UNBAN,
    MUTE,
    UNMUTE,
    CHANGE_ROLE,
    RENAME_THREAD,
    MOVE_THREAD,
    DELETE_THREAD,
    RESTORE_THREAD,
    STICKY_THREAD,
    LOCK_THREAD,
    DELETE_POST,
    RESOLVE_REPORT,
    DISMISS_REPORT,
    CREATE_CATEGORY,
    CREATE_FORUM,
    UPDATE_FORUM,
    CLOSE_POLL,
    DELETE_PROFILE_POST
}
