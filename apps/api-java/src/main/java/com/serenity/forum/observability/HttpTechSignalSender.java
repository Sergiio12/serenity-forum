package com.serenity.forum.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;

/**
 * HTTP transport to the external audit service, on the JDK's own client.
 *
 * <p>No new dependency: {@code java.net.http} ships with the platform and this
 * is the only outbound call the application makes on behalf of observability.
 *
 * <p>Every timeout is explicit. The default {@code HttpClient} has no request
 * timeout at all, which means a service that accepts the connection and then
 * stops answering would park the worker thread forever — and with a single
 * worker, that silently stops all observability.
 */
public class HttpTechSignalSender implements TechSignalSender {

    private static final Logger log = LoggerFactory.getLogger(HttpTechSignalSender.class);

    private final HttpClient client;

    private final URI endpoint;

    private final String token;

    private final Duration requestTimeout;

    private final ObjectMapper mapper;

    public HttpTechSignalSender(String endpoint, String token, Duration connectTimeout,
            Duration requestTimeout) {
        this.client = HttpClient.newBuilder()
                .connectTimeout(connectTimeout)
                // HTTP/1.1 and not the negotiated default: the audit service
                // speaks only 1.1, and letting the client try to upgrade adds a
                // round trip to every batch for nothing.
                .version(HttpClient.Version.HTTP_1_1)
                .build();
        this.endpoint = URI.create(endpoint + "/ingest/incidents");
        this.token = token;
        this.requestTimeout = requestTimeout;
        this.mapper = new ObjectMapper();
    }

    @Override
    public boolean send(List<TechSignal> batch) throws InterruptedException {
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
            // 4xx is not a transport problem: the service is up and telling us
            // the payload is wrong. Retrying it would just repeat the mistake,
            // so it is logged and dropped rather than backed off.
            if (status >= 400 && status < 500) {
                log.warn("El servicio de auditoría rechazó un lote de {} señales con {}", batch.size(),
                        status);
                return true;
            }
            if (status >= 200 && status < 300) {
                return true;
            }
            log.debug("El servicio de auditoría contestó {} a un lote de {} señales", status,
                    batch.size());
            return false;
        } catch (java.io.IOException failure) {
            log.debug("No se pudo entregar un lote de {} señales al servicio de auditoría: {}",
                    batch.size(), failure.toString());
            return false;
        }
    }

    private String toJson(List<TechSignal> batch) {
        try {
            var array = mapper.createArrayNode();
            for (TechSignal signal : batch) {
                array.add(toJson(signal));
            }
            return mapper.writeValueAsString(array);
        } catch (com.fasterxml.jackson.core.JsonProcessingException failure) {
            // A payload we cannot serialise cannot be sent. Returning an empty
            // array would silently drop the signals and look like success.
            throw new IllegalStateException("No se pudo serializar el lote de señales", failure);
        }
    }

    private ObjectNode toJson(TechSignal signal) {
        ObjectNode node = mapper.createObjectNode();
        node.put("level", signal.normalizedLevel());
        node.put("source", orDefault(signal.source(), "api"));
        node.put("message", orDefault(signal.message(), "sin mensaje"));
        putIfPresent(node, "detail", signal.detail());
        putIfPresent(node, "actor", signal.actor());
        putIfPresent(node, "path", signal.path());
        putIfPresent(node, "http_method", signal.httpMethod());
        if (signal.httpStatus() != null) {
            node.put("http_status", signal.httpStatus());
        }
        putIfPresent(node, "correlation_id", signal.correlationId());
        putIfPresent(node, "host", signal.host());
        node.put("created_at", java.time.Instant.now().getEpochSecond());
        return node;
    }

    private static String orDefault(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }

    private static void putIfPresent(ObjectNode node, String field, String value) {
        if (value != null && !value.isBlank()) {
            node.put(field, value);
        }
    }
}
