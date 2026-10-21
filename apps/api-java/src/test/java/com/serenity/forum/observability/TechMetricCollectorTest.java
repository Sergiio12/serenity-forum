package com.serenity.forum.observability;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * How the metric collector turns served requests and platform readings into
 * samples.
 *
 * <p>The interesting risk here is not that a number is wrong, it is that a series
 * silently disappears or that the counters stop resetting and every window
 * repeats the previous one. Both are covered below.
 */
class TechMetricCollectorTest {

    private static final long MS = 1_000_000L;

    @Test
    @DisplayName("counts requests and separates the ones that failed")
    void aggregatesRequestsByOutcome() {
        TechMetricCollector collector = new TechMetricCollector(sender -> true);
        collector.record(200, 10 * MS);
        collector.record(201, 20 * MS);
        collector.record(404, 5 * MS);
        collector.record(500, 30 * MS);

        Map<String, TechMetric> samples = byName(collector.snapshotAndReset());

        assertThat(samples.get("http.requests").value()).isEqualTo(4.0);
        assertThat(samples.get("http.requests.client_errors").value()).isEqualTo(1.0);
        assertThat(samples.get("http.requests.server_errors").value()).isEqualTo(1.0);
        // (10 + 20 + 5 + 30) / 4 = 16.25 ms
        assertThat(samples.get("http.requests.duration.avg").value()).isEqualTo(16.25);
        assertThat(samples.get("http.requests.duration.max").value()).isEqualTo(30.0);
        assertThat(samples.get("http.requests.duration.avg").unit()).isEqualTo("ms");
    }

    @Test
    @DisplayName("clears the window, so a snapshot never repeats the previous one")
    void resetsTheWindowAfterASnapshot() {
        TechMetricCollector collector = new TechMetricCollector(sender -> true);
        collector.record(200, 10 * MS);
        collector.snapshotAndReset();

        Map<String, TechMetric> second = byName(collector.snapshotAndReset());

        assertThat(second.get("http.requests").value()).isZero();
        // With nothing served there is no average to report, and inventing a
        // zero would draw a latency that never happened.
        assertThat(second).doesNotContainKey("http.requests.duration.avg");
    }

    @Test
    @DisplayName("always reports the platform, even with no traffic")
    void alwaysReportsThePlatform() {
        Map<String, TechMetric> samples =
                byName(new TechMetricCollector(sender -> true).snapshotAndReset());

        assertThat(samples).containsKeys("jvm.memory.heap.used", "jvm.threads.live",
                "process.uptime");
        assertThat(samples.get("jvm.memory.heap.used").unit()).isEqualTo("bytes");
        assertThat(samples.get("process.uptime").unit()).isEqualTo("s");
        assertThat(samples.get("jvm.memory.heap.used").value()).isPositive();
    }

    @Test
    @DisplayName("publishes the health of the incident circuit when there is one")
    void publishesTheIncidentQueueHealth() {
        TechSignalEmitter emitter = new TechSignalEmitter((TechSignalSender) null, 8);
        TechMetricCollector collector = new TechMetricCollector(sender -> true, emitter);
        emitter.emit(new TechSignal("ERROR", "api", "prueba", null, null, null, null, null, null,
                null));

        Map<String, TechMetric> samples = byName(collector.snapshotAndReset());

        assertThat(samples).containsKeys("audit.incidents.pending", "audit.incidents.delivered",
                "audit.incidents.dropped");
        // All three read zero, and that is correct rather than a gap: with no
        // service configured the emitter rejects the signal before queueing it,
        // and `dropped` counts only what a full queue threw away. Not having
        // configured the audit service is not a loss of diagnostics.
        assertThat(samples.get("audit.incidents.dropped").value()).isZero();
        assertThat(samples.get("audit.incidents.pending").value()).isZero();
    }

    @Test
    @DisplayName("does no work at all when the audit service is not configured")
    void staysInertWhenDisabled() {
        TechMetricCollector collector = new TechMetricCollector(null);
        collector.record(200, 10 * MS);
        collector.record(500, 10 * MS);

        // No sender means nothing is ever sent, and collecting anyway would be
        // work whose result is thrown away once a minute.
        assertThat(collector.snapshotAndReset().get(0).value()).isZero();
        collector.publish();
        // The lifetime totals behind /api/metrics are kept regardless: a
        // scraper does not depend on the audit service being configured.
        assertThat(collector.lifetime().requests()).isEqualTo(2);
        assertThat(collector.lifetime().serverErrors()).isEqualTo(1);
        assertThat(collector.lifetime().totalNanos()).isEqualTo(20 * MS);
        assertThat(collector.lifetime().slowestNanos()).isEqualTo(10 * MS);
    }

    @Test
    @DisplayName("hands the snapshot to the transport on its own thread")
    void deliversTheSnapshot() throws InterruptedException {
        CountDownLatch delivered = new CountDownLatch(1);
        List<TechMetric> received = new CopyOnWriteArrayList<>();
        TechMetricCollector collector = new TechMetricCollector(batch -> {
            received.addAll(batch);
            delivered.countDown();
            return true;
        });
        collector.record(200, 10 * MS);

        collector.publish();

        assertThat(delivered.await(5, TimeUnit.SECONDS)).isTrue();
        assertThat(received).extracting(TechMetric::name).contains("http.requests",
                "jvm.memory.heap.used");
    }

    private static Map<String, TechMetric> byName(List<TechMetric> samples) {
        return samples.stream().collect(Collectors.toMap(TechMetric::name, Function.identity()));
    }
}
