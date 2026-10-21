package com.serenity.forum.ai;

import com.serenity.forum.config.AiProperties;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.LongAdder;
import java.util.function.Supplier;

/**
 * The one door every provider is called through. It does not know the task;
 * it enforces what any task must respect: a time budget per call, a bounded
 * number of calls in flight, a breaker that stops asking a provider which
 * keeps failing, a fallback so the caller always gets an answer, and a log
 * that counts without ever keeping the content. It also refuses, at start
 * up, any provider that would send content outside the process unless the
 * configuration says the owner decided so (ADR 0014).
 */
@Component
public class AiGateway {

    private static final Logger LOG = LoggerFactory.getLogger(AiGateway.class);

    private final AiProperties properties;
    private final Clock clock;
    private final List<AiProvider> providers;
    private final Map<String, Breaker> breakers = new ConcurrentHashMap<>();
    private final ThreadPoolExecutor executor;

    @Autowired
    public AiGateway(AiProperties properties, List<AiProvider> providers) {
        this(properties, providers, Clock.systemUTC());
    }

    AiGateway(AiProperties properties, List<AiProvider> providers, Clock clock) {
        this.properties = properties;
        this.clock = clock;
        this.providers = List.copyOf(providers);
        for (AiProvider provider : this.providers) {
            if (provider.locality() == AiLocality.EXTERNAL && !properties.allowExternal()) {
                throw new IllegalStateException("El proveedor de IA «" + provider.id() + "» enviaría contenido fuera"
                        + " del proceso y serenity.ai.allow-external no lo permite. Es una decisión del propietario,"
                        + " no un valor por defecto.");
            }
            breakers.put(provider.id(), new Breaker(provider));
        }
        int threads = Math.max(2, Runtime.getRuntime().availableProcessors());
        this.executor = new ThreadPoolExecutor(threads, threads, 60, TimeUnit.SECONDS, new SynchronousQueue<>(),
                runnable -> {
                    Thread thread = new Thread(runnable, "ai-gateway");
                    thread.setDaemon(true);
                    return thread;
                });
        executor.allowCoreThreadTimeOut(true);
        LOG.info("ai gateway ready providers={} enabled={} allowExternal={} timeoutMs={}",
                this.providers.stream().map(AiProvider::id).toList(), properties.enabled(),
                properties.allowExternal(), properties.timeoutMillis());
    }

    /** The provider to ask for a capability; a local one wins over a remote one. */
    public Optional<AiProvider> providerFor(AiCapability capability) {
        return providers.stream()
                .filter(provider -> provider.supports(capability))
                .min(Comparator.comparing(provider -> provider.locality() == AiLocality.LOCAL ? 0 : 1));
    }

    /**
     * Runs the task of a provider within the guard rails and returns its
     * answer, or the fallback when the gateway is disabled, the breaker of the
     * provider is open, the pool is full, the task throws or it runs out of
     * time. The fallback is computed on the calling thread and must be cheap.
     */
    public <T> T call(AiProvider provider, AiCapability capability, Callable<T> task, Supplier<T> fallback) {
        Breaker breaker = breakers.computeIfAbsent(provider.id(), id -> new Breaker(provider));
        if (!properties.enabled() || !breaker.allows(clock.instant())) {
            breaker.fallbacks.increment();
            return fallback.get();
        }
        Future<T> future;
        try {
            future = executor.submit(task);
        } catch (RejectedExecutionException full) {
            breaker.failed(clock.instant(), capability, "sin hilos libres");
            return fallback.get();
        }
        try {
            T answer = future.get(properties.timeoutMillis(), TimeUnit.MILLISECONDS);
            breaker.succeeded();
            return answer;
        } catch (TimeoutException slow) {
            future.cancel(true);
            breaker.failed(clock.instant(), capability, "tiempo agotado");
            return fallback.get();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            future.cancel(true);
            breaker.failed(clock.instant(), capability, "interrumpido");
            return fallback.get();
        } catch (Exception failure) {
            breaker.failed(clock.instant(), capability, failure.getClass().getSimpleName());
            return fallback.get();
        }
    }

    /** Counters per registered provider, numbers only. */
    public List<AiProviderStatus> status() {
        List<AiProviderStatus> statuses = new ArrayList<>();
        for (AiProvider provider : providers) {
            Breaker breaker = breakers.get(provider.id());
            statuses.add(new AiProviderStatus(provider.id(), provider.locality(), breaker.calls.sum(),
                    breaker.failures.sum(), breaker.fallbacks.sum(), !breaker.allows(clock.instant())));
        }
        return statuses;
    }

    @PreDestroy
    void shutdown() {
        executor.shutdownNow();
    }

    /**
     * Consecutive failures open the breaker for a window; after it, one call
     * is let through and its result decides whether the breaker closes again.
     */
    private final class Breaker {

        private final AiProvider provider;
        private final LongAdder calls = new LongAdder();
        private final LongAdder failures = new LongAdder();
        private final LongAdder fallbacks = new LongAdder();
        private int consecutiveFailures;
        private Instant openedAt;
        private boolean probing;

        private Breaker(AiProvider provider) {
            this.provider = provider;
        }

        synchronized boolean allows(Instant now) {
            if (openedAt == null) {
                return true;
            }
            if (probing || now.isBefore(openedAt.plusSeconds(properties.circuitOpenSeconds()))) {
                return false;
            }
            probing = true;
            return true;
        }

        synchronized void succeeded() {
            calls.increment();
            consecutiveFailures = 0;
            if (openedAt != null) {
                LOG.info("ai provider recovered id={}", provider.id());
            }
            openedAt = null;
            probing = false;
        }

        synchronized void failed(Instant now, AiCapability capability, String reason) {
            failures.increment();
            fallbacks.increment();
            consecutiveFailures++;
            probing = false;
            if (openedAt != null || consecutiveFailures >= properties.circuitFailures()) {
                boolean justOpened = openedAt == null;
                openedAt = now;
                consecutiveFailures = 0;
                if (justOpened) {
                    LOG.warn("ai provider circuit opened id={} capability={} reason={} seconds={}", provider.id(),
                            capability, reason, properties.circuitOpenSeconds());
                    return;
                }
            }
            LOG.debug("ai provider call failed id={} capability={} reason={}", provider.id(), capability, reason);
        }
    }
}
