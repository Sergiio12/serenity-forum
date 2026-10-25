package com.serenity.forum.ai;

import com.serenity.forum.config.AiProperties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The guard rails of the gateway, with no provider doing real work: the
 * fallback always answers, a slow or failing provider is cut off for a
 * window and let back in after one good probe, and nothing external
 * registers unless the configuration says so.
 */
class AiGatewayTest {

    private static final AiProperties FAST = new AiProperties(true, false, 100, 3, 60);

    private final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-10-09T10:00:00Z"));
    private final Clock clock = new Clock() {
        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now.get();
        }
    };
    private AiGateway gateway;

    @AfterEach
    void shutdown() {
        if (gateway != null) {
            gateway.shutdown();
        }
    }

    @Test
    void anExternalProviderIsRefusedUnlessTheOwnerAllowedIt() {
        AiProvider remote = provider("remote-x", AiLocality.EXTERNAL);

        assertThatThrownBy(() -> new AiGateway(FAST, List.of(remote), clock))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("remote-x")
                .hasMessageContaining("allow-external");

        gateway = new AiGateway(new AiProperties(true, true, 100, 3, 60), List.of(remote), clock);
        assertThat(gateway.status()).extracting(AiProviderStatus::id).containsExactly("remote-x");
    }

    @Test
    void aLocalProviderWinsOverARemoteOneForTheSameCapability() {
        AiProvider remote = provider("remote", AiLocality.EXTERNAL);
        AiProvider local = provider("local", AiLocality.LOCAL);
        gateway = new AiGateway(new AiProperties(true, true, 100, 3, 60), List.of(remote, local), clock);

        assertThat(gateway.providerFor(AiCapability.RISK_CLASSIFICATION)).map(AiProvider::id).contains("local");
    }

    @Test
    void aDisabledGatewayAnswersWithTheFallbackAndNeverRunsTheTask() {
        AiProvider local = provider("local", AiLocality.LOCAL);
        gateway = new AiGateway(new AiProperties(false, false, 100, 3, 60), List.of(local), clock);
        AtomicInteger ran = new AtomicInteger();

        String answer = gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> {
            ran.incrementAndGet();
            return "provider";
        }, () -> "fallback");

        assertThat(answer).isEqualTo("fallback");
        assertThat(ran).hasValue(0);
        assertThat(gateway.status().get(0).fallbacks()).isEqualTo(1);
    }

    @Test
    void aSlowOrFailingProviderFallsBackAndOpensTheBreakerAfterRepeatedFailures() {
        AiProvider local = provider("local", AiLocality.LOCAL);
        // A full second of budget: under a loaded test run, spinning up the
        // pool thread for the very first task has taken longer than 100 ms
        // and turned a good answer into a fallback (flaky breaker counts).
        gateway = new AiGateway(new AiProperties(true, false, 1_000, 3, 60), List.of(local), clock);

        assertThat(gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> "ok", () -> "fallback"))
                .isEqualTo("ok");
        assertThat(gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> {
            Thread.sleep(3_000);
            return "late";
        }, () -> "fallback")).as("a slow provider is cut at the budget").isEqualTo("fallback");
        assertThat(gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> {
            throw new IllegalStateException("boom");
        }, () -> "fallback")).isEqualTo("fallback");
        assertThat(gateway.status().get(0).circuitOpen()).as("two failures do not open yet").isFalse();

        assertThat(gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> {
            throw new IllegalStateException("boom");
        }, () -> "fallback")).isEqualTo("fallback");
        AiProviderStatus open = gateway.status().get(0);
        assertThat(open.circuitOpen()).as("the third consecutive failure opens the breaker").isTrue();
        assertThat(open.calls()).isEqualTo(1);
        assertThat(open.failures()).isEqualTo(3);

        // While open, the task is not even submitted.
        AtomicInteger ran = new AtomicInteger();
        assertThat(gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> {
            ran.incrementAndGet();
            return "ok";
        }, () -> "fallback")).isEqualTo("fallback");
        assertThat(ran).hasValue(0);

        // After the window one probe goes through and a good answer closes it.
        now.set(now.get().plusSeconds(61));
        assertThat(gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> "ok", () -> "fallback"))
                .isEqualTo("ok");
        assertThat(gateway.status().get(0).circuitOpen()).isFalse();
        assertThat(gateway.status().get(0).fallbacks()).isEqualTo(4);
    }

    @Test
    void aFailedProbeReopensTheBreakerForAnotherWindow() {
        AiProvider local = provider("local", AiLocality.LOCAL);
        gateway = new AiGateway(new AiProperties(true, false, 100, 1, 60), List.of(local), clock);

        gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> {
            throw new IllegalStateException("boom");
        }, () -> "fallback");
        assertThat(gateway.status().get(0).circuitOpen()).isTrue();

        now.set(now.get().plusSeconds(61));
        gateway.call(local, AiCapability.RISK_CLASSIFICATION, () -> {
            throw new IllegalStateException("still broken");
        }, () -> "fallback");
        assertThat(gateway.status().get(0).circuitOpen()).isTrue();

        now.set(now.get().plusSeconds(30));
        assertThat(gateway.status().get(0).circuitOpen()).as("the window restarted at the failed probe").isTrue();
    }

    private static AiProvider provider(String id, AiLocality locality) {
        return new AiProvider() {
            @Override
            public String id() {
                return id;
            }

            @Override
            public AiLocality locality() {
                return locality;
            }

            @Override
            public Set<AiCapability> capabilities() {
                return Set.of(AiCapability.RISK_CLASSIFICATION);
            }
        };
    }
}
