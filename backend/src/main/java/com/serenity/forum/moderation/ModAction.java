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
    DELETE_ACCOUNT,
    RENAME_THREAD,
    MOVE_THREAD,
    DELETE_THREAD,
    RESTORE_THREAD,
    STICKY_THREAD,
    LOCK_THREAD,
    DELETE_POST,
    POST_APPROVED,
    POST_REJECTED,
    RESOLVE_REPORT,
    DISMISS_REPORT,
    CREATE_CATEGORY,
    CREATE_FORUM,
    UPDATE_FORUM,
    CLOSE_POLL,
    DELETE_PROFILE_POST,
    EDIT_PROFILE_POST,
    APPEAL_ASSIGN,
    APPEAL_RESOLVE,
    ISOLATE,
    UNISOLATE,
    PIN_POST,
    SPAM_FLAG,
    PERMISSION_CHANGE,
    BAN_EXPIRED,
    WARN,
    BEST_ANSWER,
    MEMBER_NOTE,
    MEMBER_NOTE_REMOVED
}
