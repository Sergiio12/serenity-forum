package com.serenity.forum.ai;

/**
 * Counters of one provider as the gateway sees it. Numbers only: the gateway
 * never keeps the content it carried.
 *
 * @param id            provider id
 * @param locality      where its content goes
 * @param calls         answers produced by the provider within budget
 * @param failures      exceptions and timeouts, in total
 * @param fallbacks     calls answered by the fallback (failure, open breaker or disabled gateway)
 * @param circuitOpen   whether the breaker is open right now
 */
public record AiProviderStatus(String id, AiLocality locality, long calls, long failures, long fallbacks,
        boolean circuitOpen) {
}
