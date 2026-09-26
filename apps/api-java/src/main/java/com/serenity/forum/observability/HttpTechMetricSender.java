package com.serenity.forum.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * HTTP transport for metric samples, on the JDK's own client.
 *
 * <p>Mirrors {@link HttpTechSignalSender} and shares its reasoning: no new
 * dependency, every timeout explicit, and no exception escapes for a transport
 * problem. The one difference that matters is the endpoint — samples go to
 * {@code /ingest/metrics}, and the service expects a bare array rather than an
 * object wrapping one.
 */
public class HttpTechMetricSender implements TechMetricSender {

    private static final Logger log = LoggerFactory.getLogger(HttpTechMetricSender.class);

    private final HttpClient client;

    private final URI endpoint;

    private final String token;

    private final Duration requestTimeout;

    private final ObjectMapper mapper;

    public HttpTechMetricSender(String endpoint, String token, Duration connectTimeout,
            Duration requestTimeout) {
        this.client = HttpClient.newBuilder()
                .connectTimeout(connectTimeout)
                // HTTP/1.1 for the same reason as the incident transport: the
                // audit service speaks only 1.1 and negotiating costs a round
                // trip per batch.
                .version(HttpClient.Version.HTTP_1_1)
                .build();
        this.endpoint = URI.create(endpoint + "/ingest/metrics");
        this.token = token;
        this.requestTimeout = requestTimeout;
        this.mapper = new ObjectMapper();
    }

    @Override
    public boolean send(List<TechMetric> batch) {
        if (batch.isEmpty()) {
            return true;
        }
        HttpRequest request = HttpRequest.newBuilder(endpoint)
                .timeout(requestTimeout)
                .header("content-type", "application/json")
                .header("x-ingest-token", token)
                .POST(HttpRequest.BodyPublishers.ofString(toJson(batch), StandardCharsets.UTF_8))
                .build();
        try {
            HttpResponse<Void> response = client.send(request, HttpResponse.BodyHandlers.discarding());
            int status = response.statusCode();
            // A 4xx means the service is up and the payload is wrong. Retrying
            // would repeat the mistake, so the batch is dropped and logged.
            if (status >= 400 && status < 500) {
                log.warn("El servicio de auditoría rechazó un lote de {} métricas con {}", batch.size(),
                        status);
                return true;
            }
            if (status >= 200 && status < 300) {
                return true;
            }
            log.debug("El servicio de auditoría contestó {} a un lote de {} métricas", status,
                    batch.size());
            return false;
        } catch (IOException failure) {
            log.debug("No se pudo entregar un lote de {} métricas al servicio de auditoría: {}",
                    batch.size(), failure.toString());
            return false;
        } catch (InterruptedException failure) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private String toJson(List<TechMetric> batch) {
        try {
            var array = mapper.createArrayNode();
            // One instant for the whole batch: the samples describe the same
            // moment, and stamping each one separately would spread a single
            // snapshot across as many seconds as measurements it holds.
            long now = Instant.now().getEpochSecond();
            for (TechMetric metric : batch) {
                array.add(toJson(metric.trimmed(), now));
            }
            return mapper.writeValueAsString(array);
        } catch (com.fasterxml.jackson.core.JsonProcessingException failure) {
            // Returning an empty array here would look like a successful
            // delivery while dropping every sample.
            throw new IllegalStateException("No se pudo serializar el lote de métricas", failure);
        }
    }

    private ObjectNode toJson(TechMetric metric, long createdAt) {
        ObjectNode node = mapper.createObjectNode();
        node.put("name", metric.name());
        node.put("value", metric.value());
        node.put("unit", metric.unit() == null || metric.unit().isBlank() ? TechMetric.COUNT
                : metric.unit());
        if (metric.host() != null && !metric.host().isBlank()) {
            node.put("host", metric.host());
        }
        node.put("created_at", createdAt);
        return node;
    }
}
