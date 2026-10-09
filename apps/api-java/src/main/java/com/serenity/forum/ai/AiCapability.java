package com.serenity.forum.ai;

/**
 * What a provider knows how to do. One capability per port of the domain
 * that actually consumes it; the family grows (moderation, recommendation,
 * embeddings, assistant) only when a consumer exists, never ahead of it.
 */
public enum AiCapability {

    /** Reads a text and says how worried the team should be about its author. */
    RISK_CLASSIFICATION
}
