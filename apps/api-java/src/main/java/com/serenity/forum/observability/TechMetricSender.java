package com.serenity.forum.observability;

import java.util.List;

/**
 * Delivers a batch of metric samples to the external audit service.
 *
 * <p>The same seam {@link TechSignalSender} provides for incidents, and for the
 * same reason: whether the bytes reach the service over HTTP or into a test
 * double is a different concern from deciding what to measure and when.
 *
 * <p>Implementations must not throw for transport problems. A metric is the least
 * important thing the application sends, and an unreachable audit service has to
 * cost a debug line, never a request.
 */
@FunctionalInterface
public interface TechMetricSender {

    /**
     * Delivers a batch of samples.
     *
     * @param batch the samples to deliver, never empty
     * @return whether the service accepted them
     */
    boolean send(List<TechMetric> batch);
}
