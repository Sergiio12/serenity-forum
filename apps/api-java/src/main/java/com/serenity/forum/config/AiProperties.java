package com.serenity.forum.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Guard rails of every provider behind the {@code ai} gateway. The defaults
 * are the safe ones: only local providers (nothing leaves the process), a
 * short time budget per call and a breaker that stops asking a provider
 * which keeps failing. {@code allowExternal} is the single switch that lets
 * a remote provider register at all, and it is off until an explicit
 * decision of the owner says otherwise (ADR 0014).
 */
@ConfigurationProperties(prefix = "serenity.ai")
public record AiProperties(boolean enabled, boolean allowExternal, int timeoutMillis, int circuitFailures,
        int circuitOpenSeconds) {

    public AiProperties {
        if (timeoutMillis <= 0) {
            throw new IllegalArgumentException("serenity.ai.timeout-millis debe ser positivo");
        }
        if (circuitFailures <= 0 || circuitOpenSeconds <= 0) {
            throw new IllegalArgumentException("Los umbrales del cortacircuitos de IA deben ser positivos");
        }
    }

    /** Defaults for unit tests and for code paths that need a gateway without a context. */
    public static AiProperties defaults() {
        return new AiProperties(true, false, 250, 5, 60);
    }
}
