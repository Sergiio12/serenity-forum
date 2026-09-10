package com.serenity.forum.moderation;

/**
 * Outcome of a batch verdict: how many reports were selected, how many were
 * actually closed and how many were skipped because they no longer existed or
 * had already been reviewed.
 */
public record BulkReportResultDto(int requested, int processed, int skipped) {
}
