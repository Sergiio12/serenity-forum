package com.serenity.forum.moderation;

/**
 * Verdict applied to every report selected in a batch operation.
 */
public enum BulkReportAction {

    /** The reported content broke the rules. */
    RESOLVE,

    /** The reviewed content was fine. */
    DISMISS
}
