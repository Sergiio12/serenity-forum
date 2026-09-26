package com.serenity.forum.observability;

import java.util.List;

/**
 * The transport that carries a batch of signals to the audit service.
 *
 * <p>Separated from {@link TechSignalEmitter} on purpose. The emitter's whole
 * job is queueing, backpressure and not breaking the request that raised the
 * signal; whether the bytes reach the service over HTTP, over a pipe, or into a
 * test double is a different concern. Without this seam the queue could only be
 * tested by standing up a server.
 */
@FunctionalInterface
public interface TechSignalSender {

    /**
     * Delivers a batch of signals.
     *
     * <p>Implementations must not throw for transport problems: they return
     * {@code false} so the emitter can back off. Throwing is reserved for
     * programming errors, which is why the emitter catches anyway.
     *
     * @param batch the signals to deliver, never empty
     * @return whether the service accepted them
     * @throws InterruptedException if the caller was interrupted while waiting
     */
    boolean send(List<TechSignal> batch) throws InterruptedException;
}
