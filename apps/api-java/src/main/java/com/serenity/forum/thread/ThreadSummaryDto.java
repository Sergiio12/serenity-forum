package com.serenity.forum.thread;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * The «map» of a thread, Discourse style: who takes part, how big the
 * conversation is and which messages gathered the most reactions. Served
 * apart from the thread page so it costs nothing to the readers who never
 * unfold it.
 *
 * @param replies       visible replies (the opening message excluded)
 * @param participants  distinct authors of visible messages
 * @param views         readers counted by the thread
 * @param reactions     reactions gathered by every visible message
 * @param createdAt     when the thread was opened
 * @param lastPostAt    latest visible activity
 * @param topPosters    busiest participants, with their message count
 * @param popularPosts  most reacted messages, an excerpt each
 */
public record ThreadSummaryDto(long replies, long participants, long views, long reactions, Instant createdAt,
        Instant lastPostAt, List<Participant> topPosters, List<PopularPost> popularPosts) {

    /** A participant of the thread and how many visible messages she wrote in it. */
    public record Participant(MemberCardDto member, long posts) {
    }

    /** A message worth jumping to: where it is, who wrote it, how it starts and how it was received. */
    public record PopularPost(Long postId, String postKey, String author, String excerpt, int reactions,
            Instant createdAt) {
    }
}
