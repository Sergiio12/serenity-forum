package com.serenity.forum.observability;

import com.serenity.forum.ai.AiGateway;
import com.serenity.forum.ai.AiProviderStatus;
import com.serenity.forum.common.ApplicationVersion;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.config.MetricsProperties;
import com.serenity.forum.search.SearchMetrics;
import com.serenity.forum.search.SearchReindexReportDto;
import com.serenity.forum.security.RateLimiter;
import com.zaxxer.hikari.HikariDataSource;
import com.zaxxer.hikari.HikariPoolMXBean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import java.lang.management.ManagementFactory;
import java.lang.management.MemoryUsage;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * {@code GET /api/metrics}: the process as a Prometheus scraper reads it.
 * Numbers only, from counters this application already keeps and from the
 * platform; nothing here touches the database, so a scrape costs the forum
 * nothing it would notice. The door opens with the operator token of
 * {@code serenity.metrics.token} in {@code Authorization: Bearer}; without a
 * token configured the route does not exist.
 */
@RestController
public class MetricsController {

    private static final String BEARER = "Bearer ";
    private static final double NANOS_PER_SECOND = 1_000_000_000.0;

    private final MetricsProperties properties;
    private final TechMetricCollector collector;
    private final AiGateway ai;
    private final RateLimiter rateLimiter;
    private final TechSignalEmitter emitter;
    private final String version;
    private final MetricSources sources;

    public MetricsController(MetricsProperties properties, TechMetricCollector collector, AiGateway ai,
            RateLimiter rateLimiter, ObjectProvider<TechSignalEmitter> emitter, ApplicationVersion version,
            MetricSources sources) {
        this.properties = properties;
        this.collector = collector;
        this.ai = ai;
        this.rateLimiter = rateLimiter;
        this.emitter = emitter.getIfAvailable();
        this.version = version.value();
        this.sources = sources;
    }

    @GetMapping("/api/metrics")
    public ResponseEntity<String> scrape(@RequestHeader(value = "Authorization", required = false) String auth) {
        if (!properties.enabled()) {
            throw new NotFoundException("No existe el recurso solicitado.");
        }
        if (!authorized(auth)) {
            throw new ForbiddenException("Token de métricas ausente o incorrecto.");
        }
        return ResponseEntity.ok()
                .header("Content-Type", PrometheusText.CONTENT_TYPE)
                .header("Cache-Control", "no-store")
                .body(render());
    }

    private boolean authorized(String header) {
        if (header == null || !header.startsWith(BEARER)) {
            return false;
        }
        byte[] offered = header.substring(BEARER.length()).trim().getBytes(StandardCharsets.UTF_8);
        byte[] expected = properties.token().getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(offered, expected);
    }

    String render() {
        PrometheusText text = new PrometheusText();
        TechMetricCollector.Lifetime http = collector.lifetime();
        text.counter("serenity_http_requests_total", "Peticiones HTTP servidas desde el arranque.")
                .sample("serenity_http_requests_total", http.requests());
        text.counter("serenity_http_request_errors_total", "Respuestas de error, por clase de estado.")
                .sample("serenity_http_request_errors_total", "class", "4xx", http.clientErrors())
                .sample("serenity_http_request_errors_total", "class", "5xx", http.serverErrors());
        text.counter("serenity_http_request_duration_seconds",
                "Duración acumulada de las peticiones; con _count permite la media por ventana.")
                .sample("serenity_http_request_duration_seconds_sum", http.totalNanos() / NANOS_PER_SECOND)
                .sample("serenity_http_request_duration_seconds_count", http.requests());
        text.gauge("serenity_http_request_duration_seconds_max", "La petición más lenta desde el arranque.")
                .sample("serenity_http_request_duration_seconds_max", http.slowestNanos() / NANOS_PER_SECOND);

        MemoryUsage heap = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        text.gauge("serenity_jvm_memory_heap_used_bytes", "Memoria de montículo en uso.")
                .sample("serenity_jvm_memory_heap_used_bytes", heap.getUsed());
        if (heap.getMax() > 0) {
            text.gauge("serenity_jvm_memory_heap_max_bytes", "Máximo de montículo que la JVM admite.")
                    .sample("serenity_jvm_memory_heap_max_bytes", heap.getMax());
        }
        text.gauge("serenity_jvm_threads_live", "Hilos vivos de la JVM.")
                .sample("serenity_jvm_threads_live", ManagementFactory.getThreadMXBean().getThreadCount());
        text.gauge("serenity_process_uptime_seconds", "Segundos desde el arranque.")
                .sample("serenity_process_uptime_seconds", ManagementFactory.getRuntimeMXBean().getUptime() / 1000.0);
        text.gauge("serenity_process_start_time_seconds", "Instante de arranque, en segundos de época.")
                .sample("serenity_process_start_time_seconds",
                        ManagementFactory.getRuntimeMXBean().getStartTime() / 1000.0);

        text.counter("serenity_ai_calls_total", "Respuestas del proveedor de IA dentro del presupuesto.");
        for (AiProviderStatus provider : ai.status()) {
            text.sample("serenity_ai_calls_total", "provider", provider.id(), provider.calls());
        }
        text.counter("serenity_ai_failures_total", "Excepciones y tiempos agotados del proveedor de IA.");
        for (AiProviderStatus provider : ai.status()) {
            text.sample("serenity_ai_failures_total", "provider", provider.id(), provider.failures());
        }
        text.counter("serenity_ai_fallbacks_total", "Llamadas respondidas por el respaldo (fallo, corte o apagado).");
        for (AiProviderStatus provider : ai.status()) {
            text.sample("serenity_ai_fallbacks_total", "provider", provider.id(), provider.fallbacks());
        }
        text.gauge("serenity_ai_circuit_open", "1 si el cortacircuitos del proveedor está abierto.");
        for (AiProviderStatus provider : ai.status()) {
            text.sample("serenity_ai_circuit_open", "provider", provider.id(), provider.circuitOpen() ? 1 : 0);
        }

        text.counter("serenity_rate_limited_total",
                "Peticiones rechazadas por los límites de ritmo, por ámbito (login, post, report…).");
        rateLimiter.rejections().forEach((scope, count) ->
                text.sample("serenity_rate_limited_total", "scope", scope, count));

        if (emitter != null) {
            text.gauge("serenity_audit_incidents_pending",
                    "Incidentes técnicos en cola hacia el servicio de auditoría.")
                    .sample("serenity_audit_incidents_pending", emitter.pendingCount());
            text.counter("serenity_audit_incidents_delivered_total", "Incidentes técnicos entregados.")
                    .sample("serenity_audit_incidents_delivered_total", emitter.deliveredCount());
            text.counter("serenity_audit_incidents_dropped_total", "Incidentes técnicos descartados por cola llena.")
                    .sample("serenity_audit_incidents_dropped_total", emitter.droppedCount());
        }

        renderPool(text);
        renderSearch(text);
        text.counter("serenity_mail_sent_total", "Correos que el relé SMTP aceptó.")
                .sample("serenity_mail_sent_total", sources.mail().sent());
        text.counter("serenity_mail_failures_total", "Correos que el relé rechazó o no llegó a recibir.")
                .sample("serenity_mail_failures_total", sources.mail().failures());
        text.counter("serenity_csp_reports_total",
                "Informes de violación de la CSP recibidos del navegador, por directiva (other = no declarada).");
        sources.csp().reports().forEach((directive, count) ->
                text.sample("serenity_csp_reports_total", "directive", directive, count));

        text.gauge("serenity_build_info", "Versión en ejecución, como etiqueta.")
                .sample("serenity_build_info", "version", version, 1);
        return text.render();
    }

    /**
     * The connection pool as HikariCP reports it through its MXBean: a
     * {@code pending} that stays above zero is the earliest sign of a
     * saturated database, long before the 5xx arrive.
     */
    private void renderPool(PrometheusText text) {
        if (!(sources.dataSource() instanceof HikariDataSource hikari) || hikari.getHikariPoolMXBean() == null) {
            return;
        }
        HikariPoolMXBean pool = hikari.getHikariPoolMXBean();
        text.gauge("serenity_db_pool_connections", "Conexiones del pool por estado.")
                .sample("serenity_db_pool_connections", "state", "active", pool.getActiveConnections())
                .sample("serenity_db_pool_connections", "state", "idle", pool.getIdleConnections())
                .sample("serenity_db_pool_connections", "state", "pending", pool.getThreadsAwaitingConnection());
        text.gauge("serenity_db_pool_connections_max", "Tamaño máximo del pool.")
                .sample("serenity_db_pool_connections_max", hikari.getMaximumPoolSize());
    }

    private void renderSearch(PrometheusText text) {
        SearchMetrics search = sources.search();
        text.counter("serenity_search_index_queries_total",
                "Consultas al índice de búsqueda propio (una búsqueda completa son dos: hilos y mensajes).")
                .sample("serenity_search_index_queries_total", search.queries());
        text.counter("serenity_search_index_query_duration_seconds",
                "Duración acumulada de las consultas al índice; con _count permite la media por ventana.")
                .sample("serenity_search_index_query_duration_seconds_sum", search.queryNanos() / NANOS_PER_SECOND)
                .sample("serenity_search_index_query_duration_seconds_count", search.queries());
        text.gauge("serenity_search_index_query_duration_seconds_max", "La consulta al índice más lenta.")
                .sample("serenity_search_index_query_duration_seconds_max",
                        search.slowestQueryNanos() / NANOS_PER_SECOND);
        text.counter("serenity_search_index_rebuilds_total", "Reconstrucciones completas del índice.")
                .sample("serenity_search_index_rebuilds_total", search.rebuilds());
        text.gauge("serenity_search_index_rebuild_running", "1 mientras hay una reconstrucción en marcha.")
                .sample("serenity_search_index_rebuild_running", sources.rebuilder().isRunning() ? 1 : 0);
        SearchReindexReportDto last = search.lastRebuild();
        if (last != null) {
            text.gauge("serenity_search_index_rebuilt_documents", "Documentos de la última reconstrucción, por tipo.")
                    .sample("serenity_search_index_rebuilt_documents", "kind", "threads", last.threads())
                    .sample("serenity_search_index_rebuilt_documents", "kind", "posts", last.posts());
            text.gauge("serenity_search_index_last_rebuild_duration_seconds", "Duración de la última reconstrucción.")
                    .sample("serenity_search_index_last_rebuild_duration_seconds", last.durationMillis() / 1000.0);
        }
    }
}
