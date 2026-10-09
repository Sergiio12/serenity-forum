package com.serenity.forum.observability;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

import jakarta.annotation.PreDestroy;

/**
 * Measures the running application and pushes a snapshot to the external audit
 * service on a fixed interval.
 *
 * <p>This is the producer the audit service was always waiting for: its
 * {@code /ingest/metrics} endpoint, its {@code metric_sample} table and its whole
 * query side existed with nothing on the other end, so the dashboards could draw
 * trends of a server that had never sent a number.
 *
 * <h2>No metrics library</h2>
 *
 * Everything here reads from {@code java.lang.management} and from two counters
 * this class owns. Adding Micrometer would be the conventional answer and it is
 * not a wrong one, but this codebase states that a dependency needs
 * justification, and for five series the platform already exposes the numbers.
 *
 * <h2>Aggregates, not samples per request</h2>
 *
 * A request does not produce a point. It moves a counter, and the snapshot turns
 * the counters into a handful of numbers: how many requests, how many failed,
 * what the average and the worst duration were. The alternative —one sample per
 * request— would make the audit store grow with traffic, which is the one thing
 * a diagnostic service must not do to the service it diagnoses. The cost is that
 * a distribution is summarised rather than kept; the average and the maximum are
 * what a person asks for first, and a histogram can be added here later without
 * changing the contract.
 *
 * <h2>The scheduler thread is not blocked</h2>
 *
 * Spring's default scheduler has a single thread, shared with ban expiry and
 * login-IP maintenance. A hung audit service would therefore delay moderation if
 * the delivery happened inline, so the snapshot is handed to a thread of its own
 * and {@link #publish} returns at once.
 */
@Component
public class TechMetricCollector {

    private static final Logger log = LoggerFactory.getLogger(TechMetricCollector.class);

    private static final double NANOS_PER_MILLI = 1_000_000.0;

    private final TechMetricSender sender;

    private final TechSignalEmitter emitter;

    private final ExecutorService delivery;

    private final AtomicLong requests = new AtomicLong();

    private final AtomicLong serverErrors = new AtomicLong();

    private final AtomicLong clientErrors = new AtomicLong();

    private final AtomicLong totalNanos = new AtomicLong();

    private final AtomicLong slowestNanos = new AtomicLong();

    // Lifetime totals, never reset: what a pull-based scraper (/api/metrics)
    // reads. The windowed counters above feed the push to the audit service.
    private final AtomicLong lifetimeRequests = new AtomicLong();

    private final AtomicLong lifetimeServerErrors = new AtomicLong();

    private final AtomicLong lifetimeClientErrors = new AtomicLong();

    private final AtomicLong lifetimeNanos = new AtomicLong();

    private final AtomicLong lifetimeSlowestNanos = new AtomicLong();

    /**
     * Creates the collector.
     *
     * <p>{@code @Autowired} is required rather than decorative: the class has two
     * constructors, and without it Spring cannot tell which one to use.
     *
     * @param senderProvider the transport, absent when the audit service is not
     *        configured
     * @param emitterProvider the incident emitter, whose counters are published as
     *        metrics so a loss of diagnostics is itself measurable
     */
    @org.springframework.beans.factory.annotation.Autowired
    public TechMetricCollector(ObjectProvider<TechMetricSender> senderProvider,
            ObjectProvider<TechSignalEmitter> emitterProvider) {
        this(senderProvider.getIfAvailable(), emitterProvider.getIfAvailable());
    }

    TechMetricCollector(TechMetricSender sender) {
        this(sender, null);
    }

    TechMetricCollector(TechMetricSender sender, TechSignalEmitter emitter) {
        this.sender = sender;
        this.emitter = emitter;
        this.delivery = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "tech-metrics");
            // A daemon so a pending delivery can never hold the JVM open on
            // shutdown: losing the last snapshot is cheaper than hanging.
            thread.setDaemon(true);
            return thread;
        });
        if (sender == null) {
            log.info("Métricas técnicas desactivadas: defina SERENITY_AUDIT_ENDPOINT y "
                    + "SERENITY_AUDIT_INGEST_TOKEN para emitirlas.");
        }
    }

    /**
     * Accounts for one served request.
     *
     * <p>Called by {@link RequestMetricsFilter} on the way out of every request,
     * so it must be cheap and must never throw: this runs inside the request
     * path, and a failure here would turn a diagnostic into an outage.
     *
     * @param status the HTTP status the response ended with
     * @param durationNanos how long the request took, in nanoseconds
     */
    public void record(int status, long durationNanos) {
        long nanos = Math.max(0, durationNanos);
        lifetimeRequests.incrementAndGet();
        lifetimeNanos.addAndGet(nanos);
        lifetimeSlowestNanos.accumulateAndGet(nanos, Math::max);
        if (status >= 500) {
            lifetimeServerErrors.incrementAndGet();
        } else if (status >= 400) {
            lifetimeClientErrors.incrementAndGet();
        }
        if (sender == null) {
            return;
        }
        requests.incrementAndGet();
        totalNanos.addAndGet(Math.max(0, durationNanos));
        if (status >= 500) {
            serverErrors.incrementAndGet();
        } else if (status >= 400) {
            clientErrors.incrementAndGet();
        }
        slowestNanos.accumulateAndGet(Math.max(0, durationNanos), Math::max);
    }

    /**
     * Takes a snapshot and hands it to the delivery thread.
     *
     * <p>Runs on the shared scheduler and returns immediately; see the class
     * comment for why the delivery does not happen here.
     */
    @Scheduled(fixedDelayString = "${serenity.audit.metrics-interval-ms:60000}",
            initialDelayString = "${serenity.audit.metrics-interval-ms:60000}")
    public void publish() {
        if (sender == null) {
            return;
        }
        List<TechMetric> snapshot = snapshotAndReset();
        if (snapshot.isEmpty()) {
            return;
        }
        delivery.execute(() -> {
            if (!sender.send(snapshot)) {
                log.debug("Snapshot de {} métricas no entregado; se descarta", snapshot.size());
            }
        });
    }

    /**
     * Reads the counters and the platform, and resets the request counters.
     *
     * <p>The counters are read and cleared as separate operations rather than one
     * atomic swap, so a request served in between is counted in the next window
     * instead of being lost. The window is therefore approximate by at most the
     * requests in flight, which is the right trade for not stopping the world
     * once a minute.
     *
     * @return the samples, never null
     */
    List<TechMetric> snapshotAndReset() {
        List<TechMetric> samples = new ArrayList<>(12);

        long served = requests.getAndSet(0);
        long failed = serverErrors.getAndSet(0);
        long rejected = clientErrors.getAndSet(0);
        long nanos = totalNanos.getAndSet(0);
        long slowest = slowestNanos.getAndSet(0);

        samples.add(TechMetric.count("http.requests", served));
        samples.add(TechMetric.count("http.requests.server_errors", failed));
        samples.add(TechMetric.count("http.requests.client_errors", rejected));
        if (served > 0) {
            samples.add(TechMetric.millis("http.requests.duration.avg", nanos / served / NANOS_PER_MILLI));
            samples.add(TechMetric.millis("http.requests.duration.max", slowest / NANOS_PER_MILLI));
        }

        MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        samples.add(TechMetric.bytes("jvm.memory.heap.used", heap.getUsed()));
        // A maximum of -1 means the platform does not publish one; storing it
        // would draw a series that dives below zero on the dashboard.
        if (heap.getMax() > 0) {
            samples.add(TechMetric.bytes("jvm.memory.heap.max", heap.getMax()));
        }
        samples.add(TechMetric.count("jvm.threads.live",
                ManagementFactory.getThreadMXBean().getThreadCount()));
        samples.add(new TechMetric("process.uptime",
                ManagementFactory.getRuntimeMXBean().getUptime() / 1000.0, "s", null));

        // The health of the observability itself. A bounded queue drops signals
        // when the audit service is down, and that is the right behaviour — but
        // silent. Publishing the counters turns "we lost diagnostics" into a
        // number that a dashboard can alarm on.
        if (emitter != null) {
            samples.add(TechMetric.count("audit.incidents.pending", emitter.pendingCount()));
            samples.add(TechMetric.count("audit.incidents.delivered", emitter.deliveredCount()));
            samples.add(TechMetric.count("audit.incidents.dropped", emitter.droppedCount()));
        }

        return samples;
    }

    /** The totals since the process started, for a scraper that keeps its own windows. */
    public Lifetime lifetime() {
        return new Lifetime(lifetimeRequests.get(), lifetimeServerErrors.get(), lifetimeClientErrors.get(),
                lifetimeNanos.get(), lifetimeSlowestNanos.get());
    }

    /**
     * Request totals since start.
     *
     * @param requests     requests served
     * @param serverErrors responses with a 5xx status
     * @param clientErrors responses with a 4xx status
     * @param totalNanos   sum of the durations
     * @param slowestNanos the slowest request seen
     */
    public record Lifetime(long requests, long serverErrors, long clientErrors, long totalNanos, long slowestNanos) {
    }

    /** Stops the delivery thread. A pending snapshot is dropped, not waited for. */
    @PreDestroy
    void shutdown() {
        delivery.shutdownNow();
    }
}
