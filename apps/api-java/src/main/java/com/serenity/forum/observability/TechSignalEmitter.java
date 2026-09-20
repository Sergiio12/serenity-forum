package com.serenity.forum.observability;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import jakarta.annotation.PreDestroy;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Fire-and-forget emission of technical signals to the external audit service.
 *
 * <p>This class is the entire technical-observability surface left inside the
 * application. It holds no incident, keeps no table, and exposes no endpoint:
 * it puts signals on a queue and a single worker thread delivers them. Storage,
 * querying and retention live in the Rust service.
 *
 * <h2>Why it cannot break the request</h2>
 *
 * Recording that something went wrong must never be the reason something else
 * goes wrong. So {@link #emit} does one thing — offer to a bounded queue — and
 * returns. It never blocks, never throws, and never touches the database. If the
 * queue is full the signal is dropped and counted; losing a diagnostic is
 * acceptable, delaying a user's request because a logging service is down is not.
 *
 * <h2>Why the queue is bounded</h2>
 *
 * An unbounded queue turns a dead audit service into an out-of-memory failure of
 * the forum. Under load with the service down, signals would accumulate without
 * limit and the application would die for a reason that has nothing to do with
 * serving its users. The bound makes the failure small and visible instead.
 *
 * <h2>Why there is a backoff</h2>
 *
 * Without one, a worker facing a dead service would spend every batch waiting
 * for a connection timeout: the queue would stay full, every signal would be
 * dropped, and the worker would burn a CPU retrying. The backoff lets it sleep
 * instead, and it recovers on its own when the service comes back.
 */
@Component
public class TechSignalEmitter {

    private static final Logger log = LoggerFactory.getLogger(TechSignalEmitter.class);

    /** How many signals are drained and sent in one request. */
    private static final int BATCH_SIZE = 32;

    /** Consecutive failures before the worker sleeps instead of retrying. */
    private static final int FAILURES_BEFORE_BACKOFF = 3;

    /** How long the worker sleeps once backing off. */
    private static final long BACKOFF_MILLIS = 5_000;

    /** How many dropped signals are reported before the log goes quiet. */
    private static final long DROPS_BETWEEN_WARNINGS = 100;

    private final BlockingQueue<TechSignal> queue;

    private final TechSignalSender sender;

    private final boolean enabled;

    private final Thread worker;

    private final AtomicLong dropped = new AtomicLong();

    private final AtomicLong delivered = new AtomicLong();

    private volatile boolean running = true;

    // `@Autowired` es obligatorio aquí, no decorativo: la clase tiene dos
    // constructores y sin la anotación Spring no sabe cuál usar y pide uno sin
    // argumentos que no existe.
    @Autowired
    public TechSignalEmitter(ObjectProvider<TechSignalSender> senderProvider,
            @Value("${serenity.audit.queue-capacity:1024}") int queueCapacity) {
        // `ObjectProvider` and not a plain parameter: the sender bean only
        // exists when the audit service is configured, and injecting an absent
        // bean would fail the context instead of degrading.
        this(senderProvider.getIfAvailable(), queueCapacity);
    }

    TechSignalEmitter(TechSignalSender sender, int queueCapacity) {
        this.sender = sender;
        // A capacity below 1 would make the queue useless and every emit a drop.
        this.queue = new ArrayBlockingQueue<>(Math.max(1, queueCapacity));
        this.enabled = sender != null;
        if (!this.enabled) {
            this.worker = null;
            log.info("Emisión de señales técnicas desactivada: no hay servicio de auditoría configurado");
            return;
        }
        this.worker = new Thread(this::drain, "tech-signal-emitter");
        // Daemon so that a JVM shutdown is not held up by a service that is not
        // answering. Losing the last few signals is the right trade.
        this.worker.setDaemon(true);
        this.worker.start();
    }

    /**
     * Queues one signal. Never blocks and never throws.
     *
     * @return whether the signal was accepted into the queue
     */
    public boolean emit(TechSignal signal) {
        if (!enabled || signal == null) {
            return false;
        }
        if (queue.offer(signal.trimmed())) {
            return true;
        }
        long total = dropped.incrementAndGet();
        // Warn once in a while and not once per signal: a dead audit service
        // under load would otherwise bury the application log, which is the one
        // thing still working and worth reading.
        if (total % DROPS_BETWEEN_WARNINGS == 1) {
            log.warn("La cola de señales técnicas está llena; {} señales descartadas hasta ahora. "
                    + "¿Está en marcha el servicio de auditoría?", total);
        }
        return false;
    }

    /** Signals accepted into the queue since startup. */
    public long deliveredCount() {
        return delivered.get();
    }

    /**
     * Signals that did not reach the audit service since startup, whether they
     * were dropped at the queue or lost with a batch that failed to deliver.
     *
     * <p>Both cases count as the same thing because that is what the number is
     * for: telling an operator how much diagnostic history is missing. Counting
     * only the queue drops would make the metric read zero during exactly the
     * outage it exists to reveal.
     */
    public long droppedCount() {
        return dropped.get();
    }

    /** Signals waiting to be sent. Exposed so an operator can see a backlog. */
    public int pendingCount() {
        return queue.size();
    }

    /**
     * Stops the worker, giving the queue a moment to drain.
     *
     * <p>The wait is bounded. Waiting indefinitely for a service that is not
     * answering would turn a clean shutdown into a hung one, and the signals in
     * the queue are diagnostics — worth a few seconds, not worth a stuck deploy.
     */
    @PreDestroy
    public void shutdown() {
        running = false;
        if (worker == null) {
            return;
        }
        worker.interrupt();
        try {
            worker.join(2_000);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
        long lost = queue.size();
        if (lost > 0) {
            log.info("Se descartan {} señales técnicas sin entregar al parar la aplicación", lost);
        }
    }

    /** The worker loop: drains the queue in batches until stopped. */
    private void drain() {
        int consecutiveFailures = 0;
        while (running) {
            try {
                TechSignal first = queue.poll(500, TimeUnit.MILLISECONDS);
                if (first == null) {
                    continue;
                }
                List<TechSignal> batch = new ArrayList<>(BATCH_SIZE);
                batch.add(first);
                // Drain whatever is already waiting rather than sending one
                // request per signal: a burst of errors after a restart would
                // otherwise mean a burst of connections.
                queue.drainTo(batch, BATCH_SIZE - 1);

                if (sender.send(batch)) {
                    delivered.addAndGet(batch.size());
                    consecutiveFailures = 0;
                    continue;
                }
                // El lote no llegó: esas señales se han perdido. Se cuentan con
                // las descartadas por cola llena, porque para quien mira el número
                // son la misma cosa —historia de diagnóstico que falta— y no
                // contarlo dejaría la métrica a cero justo durante la caída que
                // existe para revelar.
                dropped.addAndGet(batch.size());
                consecutiveFailures++;
                if (consecutiveFailures >= FAILURES_BEFORE_BACKOFF) {
                    log.warn("El servicio de auditoría no responde; se pausa la emisión {} ms",
                            BACKOFF_MILLIS);
                    Thread.sleep(BACKOFF_MILLIS);
                    consecutiveFailures = 0;
                }
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return;
            } catch (RuntimeException failure) {
                // A worker that dies on an unexpected exception would stop all
                // observability silently. It is logged and the loop continues.
                log.error("Fallo inesperado al emitir señales técnicas", failure);
            }
        }
    }
}
