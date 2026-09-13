package com.serenity.forum.moderation;

/**
 * Lifecycle of a content report: open while awaiting review, then resolved or dismissed.
 */
public enum ReportStatus {
    OPEN,
    RESOLVED,
    DISMISSED
}
