package com.serenity.forum.safety;

/**
 * Headline counters of the safety queue.
 *
 * @param open     signals waiting for a person
 * @param openHigh of those, the ones with a HIGH match
 * @param reviewed signals already seen (still retained)
 */
public record SafetyOverviewDto(long open, long openHigh, long reviewed) {
}
