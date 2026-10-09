package com.serenity.forum.ai;

import java.util.Set;

/**
 * Identity card of something that performs an {@link AiCapability}. The
 * actual work goes through a port of the domain that consumes it (for
 * example {@code safety.RiskClassifier}); this interface only tells the
 * gateway who the provider is, where the content goes and what it can do,
 * so the gateway can enforce the guard rails without knowing the task.
 */
public interface AiProvider {

    /** Stable short name, recorded next to whatever the provider produced. */
    String id();

    /** Whether the content stays in this process. */
    AiLocality locality();

    /** What this provider can be asked for. */
    Set<AiCapability> capabilities();

    /** Convenience for the gateway and for the records it keeps. */
    default boolean supports(AiCapability capability) {
        return capabilities().contains(capability);
    }
}
