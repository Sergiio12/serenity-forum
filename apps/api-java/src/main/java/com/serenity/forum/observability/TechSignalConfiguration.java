package com.serenity.forum.observability;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;

/**
 * Wires the transport to the external audit service, or declines to.
 *
 * <h2>No token, no bean</h2>
 *
 * When the endpoint or the token is missing, no {@link TechSignalSender} is
 * created at all and {@link TechSignalEmitter} runs disabled. The alternative —
 * creating a sender that is going to be rejected — would spend a connection
 * timeout on every batch and fill the log with failures that were configured on
 * purpose.
 *
 * <h2>The token comes from the environment</h2>
 *
 * {@code application.yml} has no literal token and no default one. It reads
 * {@code SERENITY_AUDIT_INGEST_TOKEN}, and if that is unset the emitter is off.
 * A committed default would be a shared secret in version control, which is the
 * same mistake as the literal JWT signing key this codebase already carries and
 * should not repeat.
 */
@Configuration
public class TechSignalConfiguration {

    private static final Logger log = LoggerFactory.getLogger(TechSignalConfiguration.class);

    /**
     * The HTTP transport, when the service is configured.
     *
     * @return the sender, or {@code null} to leave emission disabled
     */
    @Bean
    public TechSignalSender techSignalSender(
            @Value("${serenity.audit.endpoint:}") String endpoint,
            @Value("${serenity.audit.token:}") String token,
            @Value("${serenity.audit.connect-timeout-ms:2000}") long connectTimeoutMs,
            @Value("${serenity.audit.request-timeout-ms:5000}") long requestTimeoutMs) {
        if (isBlank(endpoint) || isBlank(token)) {
            log.info("Servicio de auditoría técnica sin configurar: los incidentes no se emitirán. "
                    + "Defina SERENITY_AUDIT_ENDPOINT y SERENITY_AUDIT_INGEST_TOKEN para activarlo.");
            return null;
        }
        log.info("Señales técnicas dirigidas a {}", endpoint);
        return new HttpTechSignalSender(endpoint.trim(), token.trim(),
                Duration.ofMillis(connectTimeoutMs), Duration.ofMillis(requestTimeoutMs));
    }

    /**
     * The metric transport, when the service is configured.
     *
     * <p>Shares the endpoint and the token with the incident transport: they are
     * the same service, and asking for a second pair of variables would only
     * create a way to configure them inconsistently. When the service is absent
     * both are off, and {@link TechMetricCollector} does no work at all.
     *
     * @return the sender, or {@code null} to leave metrics disabled
     */
    @Bean
    public TechMetricSender techMetricSender(
            @Value("${serenity.audit.endpoint:}") String endpoint,
            @Value("${serenity.audit.token:}") String token,
            @Value("${serenity.audit.connect-timeout-ms:2000}") long connectTimeoutMs,
            @Value("${serenity.audit.request-timeout-ms:5000}") long requestTimeoutMs) {
        if (isBlank(endpoint) || isBlank(token)) {
            return null;
        }
        return new HttpTechMetricSender(endpoint.trim(), token.trim(),
                Duration.ofMillis(connectTimeoutMs), Duration.ofMillis(requestTimeoutMs));
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
