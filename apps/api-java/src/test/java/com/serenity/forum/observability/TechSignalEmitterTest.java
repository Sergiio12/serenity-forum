package com.serenity.forum.observability;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

/**
 * Behaviour of the emission queue.
 *
 * <p>These tests are about the one property that matters: recording that
 * something went wrong must never be the reason something else goes wrong. The
 * transport is a test double, so what is exercised here is the queueing, the
 * backpressure and the worker's refusal to die — not HTTP.
 */
class TechSignalEmitterTest {

    /**
     * Waits for a condition instead of asserting immediately.
     *
     * <p>The worker delivers on its own thread, so "the sender saw the batch" and
     * "the emitter has counted it" are two different instants. Asserting on the
     * second right after observing the first is a race that fails sometimes and
     * teaches nothing.
     */
    private static void awaitUntil(java.util.function.BooleanSupplier condition, String what)
            throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5_000;
        while (!condition.getAsBoolean()) {
            if (System.currentTimeMillis() > deadline) {
                throw new AssertionError("no se cumplió a tiempo: " + what);
            }
            Thread.sleep(10);
        }
    }

    private static TechSignal signal(String message) {
        return new TechSignal("ERROR", "api", message, null, null, null, null, null, null, null);
    }

    /** A sender that records what it was given and can be told how to answer. */
    private static final class RecordingSender implements TechSignalSender {
        final List<TechSignal> received = new CopyOnWriteArrayList<>();
        final AtomicInteger calls = new AtomicInteger();
        volatile boolean accept = true;
        volatile CountDownLatch delivered;

        @Override
        public boolean send(List<TechSignal> batch) {
            received.addAll(batch);
            calls.incrementAndGet();
            CountDownLatch latch = delivered;
            if (latch != null) {
                latch.countDown();
            }
            return accept;
        }
    }

    @Test
    void una_señal_emitida_llega_al_servicio() throws Exception {
        RecordingSender sender = new RecordingSender();
        sender.delivered = new CountDownLatch(1);
        TechSignalEmitter emitter = new TechSignalEmitter(sender, 16);

        assertThat(emitter.emit(signal("Fallo al guardar el voto"))).isTrue();
        assertThat(sender.delivered.await(5, TimeUnit.SECONDS)).isTrue();
        awaitUntil(() -> emitter.deliveredCount() == 1, "el contador de entregadas");

        assertThat(sender.received).hasSize(1);
        assertThat(sender.received.get(0).message()).isEqualTo("Fallo al guardar el voto");
        assertThat(emitter.droppedCount()).isZero();
        emitter.shutdown();
    }

    /**
     * A burst is drained into one request rather than one request per signal.
     * After a restart a flood of errors is normal, and a flood of connections is
     * not what the audit service needs at that moment.
     */
    @Test
    void un_burst_se_entrega_en_un_solo_lote() throws Exception {
        RecordingSender sender = new RecordingSender();
        sender.delivered = new CountDownLatch(1);
        TechSignalEmitter emitter = new TechSignalEmitter(sender, 256);

        for (int index = 0; index < 20; index++) {
            emitter.emit(signal("incidente " + index));
        }
        awaitUntil(() -> sender.received.size() == 20, "las 20 señales entregadas");
        awaitUntil(() -> emitter.deliveredCount() == 20, "el contador de entregadas");

        // Una petición por señal serían 20 llamadas; el agrupamiento las reduce.
        assertThat(sender.calls.get()).isLessThan(20);
        assertThat(emitter.droppedCount()).isZero();
        emitter.shutdown();
    }

    /**
     * The queue is bounded, so a dead service under load drops signals instead of
     * growing until the application runs out of memory.
     */
    @Test
    void cuando_la_cola_se_llena_se_descarta_en_vez_de_bloquear() {
        TechSignalEmitter emitter = new TechSignalEmitter(batch -> false, 4);

        // Con un remitente que siempre falla y un trabajador que duerme entre
        // reintentos, la cola se llena enseguida.
        List<Boolean> accepted = new ArrayList<>();
        for (int index = 0; index < 200; index++) {
            accepted.add(emitter.emit(signal("incidente " + index)));
        }

        assertThat(accepted).contains(false);
        assertThat(emitter.droppedCount()).isPositive();
        assertThat(emitter.pendingCount()).isLessThanOrEqualTo(4);
        emitter.shutdown();
    }

    /**
     * With no audit service configured the emitter is a no-op. The forum must run
     * exactly as well without it — that is the whole point of the boundary.
     */
    @Test
    void sin_servicio_configurado_no_se_emite_nada_y_no_falla() {
        TechSignalEmitter emitter = new TechSignalEmitter((TechSignalSender) null, 16);

        assertThat(emitter.emit(signal("nadie escucha"))).isFalse();
        assertThat(emitter.deliveredCount()).isZero();
        assertThat(emitter.droppedCount()).isZero();
        // Parar dos veces no debe romper: el contexto puede cerrarse más de una
        // vez en las pruebas.
        emitter.shutdown();
        emitter.shutdown();
    }

    /**
     * A sender that throws must not kill the worker. A dead worker would stop all
     * observability silently, which is worse than the failure that caused it.
     */
    @Test
    void un_remitente_que_lanza_no_mata_al_trabajador() throws Exception {
        AtomicInteger calls = new AtomicInteger();
        CountDownLatch second = new CountDownLatch(1);
        TechSignalSender flaky = batch -> {
            if (calls.incrementAndGet() == 1) {
                throw new IllegalStateException("fallo simulado");
            }
            second.countDown();
            return true;
        };
        TechSignalEmitter emitter = new TechSignalEmitter(flaky, 16);

        // Se emite de una en una: si las dos estuvieran en la cola a la vez, el
        // trabajador se las llevaría en el mismo lote y no habría segunda llamada
        // que observar.
        emitter.emit(signal("primera"));
        awaitUntil(() -> calls.get() >= 1, "la primera llamada, que lanza");
        emitter.emit(signal("segunda"));

        assertThat(second.await(5, TimeUnit.SECONDS))
                .as("el trabajador debería seguir vivo tras la excepción")
                .isTrue();
        emitter.shutdown();
    }

    /** A null signal is dropped rather than throwing at the caller. */
    @Test
    void una_senal_nula_no_lanza() {
        TechSignalEmitter emitter = new TechSignalEmitter(batch -> true, 16);
        assertThat(emitter.emit(null)).isFalse();
        emitter.shutdown();
    }

    // ---- recorte y normalización -------------------------------------------

    @Test
    void los_campos_demasiado_largos_se_recortan_antes_de_salir() {
        TechSignal longOne = new TechSignal("ERROR", "x".repeat(200), "m".repeat(2000),
                "d".repeat(20000), "a".repeat(500), "/".repeat(2000), "GETGETGETGET", 500, null,
                null);
        TechSignal trimmed = longOne.trimmed();

        assertThat(trimmed.source()).hasSize(40);
        assertThat(trimmed.message()).hasSizeLessThanOrEqualTo(TechSignal.MAX_MESSAGE);
        assertThat(trimmed.detail()).hasSizeLessThanOrEqualTo(TechSignal.MAX_DETAIL);
        assertThat(trimmed.path()).hasSizeLessThanOrEqualTo(TechSignal.MAX_PATH);
        assertThat(trimmed.httpMethod()).hasSize(10);
        // El estado no se toca: recortarlo convertiría un 500 en otra cosa.
        assertThat(trimmed.httpStatus()).isEqualTo(500);
    }

    /**
     * Fields that are blank become absent rather than empty strings. On the other
     * side of the boundary the console shows a dash for absent and a blank cell
     * for empty, and the difference is readable.
     */
    @Test
    void los_campos_en_blanco_quedan_ausentes() {
        TechSignal trimmed = new TechSignal("INFO", "  ", "mensaje", "   ", "", null, " ", null,
                "  ", null).trimmed();
        assertThat(trimmed.source()).isEqualTo("api");
        assertThat(trimmed.detail()).isNull();
        assertThat(trimmed.actor()).isNull();
        assertThat(trimmed.httpMethod()).isNull();
        assertThat(trimmed.correlationId()).isNull();
    }

    /**
     * The audit service's schema has a CHECK constraint on the level. Sending one
     * it does not know would drop the whole signal, so unknown levels degrade to
     * INFO instead of being refused.
     */
    @Test
    void un_nivel_desconocido_degrada_a_info_en_vez_de_perderse() {
        assertThat(levelOf("CRITICAL")).isEqualTo("INFO");
        assertThat(levelOf(null)).isEqualTo("INFO");
        assertThat(levelOf("  error  ")).isEqualTo("ERROR");
        assertThat(levelOf("warn")).isEqualTo("WARN");
        assertThat(levelOf("debug")).isEqualTo("DEBUG");
    }

    private static String levelOf(String level) {
        return new TechSignal(level, "api", "m", null, null, null, null, null, null, null)
                .normalizedLevel();
    }
}
