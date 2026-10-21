package com.serenity.forum.moderation;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * What waits for a staff verdict, broken down for the staff bar: open
 * reports, open appeals and held messages. {@code count} keeps the sum the
 * navigation badge has always read.
 */
public record PendingCountDto(long reports, long appeals, long quarantined) {

    /** Sum of the three queues; the historical shape of the endpoint. */
    @JsonProperty
    public long count() {
        return reports + appeals + quarantined;
    }
}
