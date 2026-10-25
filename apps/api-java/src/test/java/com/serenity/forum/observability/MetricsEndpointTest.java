package com.serenity.forum.observability;

import com.serenity.forum.ai.AiGateway;
import com.serenity.forum.common.ApplicationVersion;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.config.MetricsProperties;
import com.serenity.forum.mail.MailMetrics;
import com.serenity.forum.search.SearchMetrics;
import com.serenity.forum.security.RateLimiter;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The scrape endpoint: an operator token opens it, a forum role does not,
 * and what comes out is the Prometheus text format with the families the
 * dashboards need (HTTP, JVM, process, AI gateway, build).
 */
class MetricsEndpointTest extends BaseIntegrationTest {

    @Test
    void theOperatorTokenOpensTheDoorAndNothingElseDoes() throws Exception {
        mockMvc.perform(get("/api/metrics")).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/metrics").header("Authorization", "Bearer wrong-token"))
                .andExpect(status().isForbidden());

        // An administrator of the forum is not an operator of the process.
        String adminToken = login("admin", "Serenidad2026");
        getAs("/api/metrics", adminToken).andExpect(status().isForbidden());

        MvcResult result = mockMvc.perform(get("/api/metrics").header("Authorization", "Bearer test-metrics-token"))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(result.getResponse().getContentType()).isEqualTo(PrometheusText.CONTENT_TYPE);
        assertThat(result.getResponse().getHeader("Cache-Control")).isEqualTo("no-store");
    }

    @Test
    void theExpositionCarriesTheFamiliesInPrometheusTextFormat() throws Exception {
        // At least the requests of this test have been served by now.
        mockMvc.perform(get("/api/health")).andExpect(status().isOk());
        String body = mockMvc.perform(get("/api/metrics").header("Authorization", "Bearer test-metrics-token"))
                .andReturn().getResponse().getContentAsString();

        assertThat(body).contains("# TYPE serenity_http_requests_total counter")
                .contains("# HELP serenity_http_requests_total ")
                .contains("serenity_http_request_errors_total{class=\"4xx\"} ")
                .contains("serenity_http_request_errors_total{class=\"5xx\"} ")
                .contains("serenity_http_request_duration_seconds_sum ")
                .contains("serenity_http_request_duration_seconds_count ")
                .contains("# TYPE serenity_jvm_memory_heap_used_bytes gauge")
                .contains("serenity_jvm_threads_live ")
                .contains("serenity_process_uptime_seconds ")
                .contains("serenity_ai_calls_total{provider=\"local-rules\"} ")
                .contains("serenity_ai_circuit_open{provider=\"local-rules\"} 0")
                .contains("# TYPE serenity_rate_limited_total counter")
                .contains("serenity_db_pool_connections{state=\"active\"} ")
                .contains("serenity_db_pool_connections{state=\"pending\"} ")
                .contains("serenity_db_pool_connections_max ")
                .contains("# TYPE serenity_search_index_queries_total counter")
                .contains("serenity_search_index_query_duration_seconds_count ")
                .contains("serenity_search_index_rebuild_running 0")
                .contains("# TYPE serenity_mail_sent_total counter")
                .contains("serenity_mail_failures_total ")
                .contains("serenity_build_info{version=\"");

        long served = Long.parseLong(body.lines()
                .filter(line -> line.startsWith("serenity_http_requests_total "))
                .findFirst().orElseThrow().substring("serenity_http_requests_total ".length()));
        assertThat(served).isGreaterThanOrEqualTo(1);

        // Every non-comment line is "name[{labels}] value" and every value parses.
        body.lines().filter(line -> !line.startsWith("#") && !line.isBlank()).forEach(line -> {
            int space = line.lastIndexOf(' ');
            assertThat(space).as(line).isPositive();
            assertThat(Double.parseDouble(line.substring(space + 1))).isNotNaN();
        });
    }

    @Test
    @SuppressWarnings("unchecked")
    void withoutATokenConfiguredTheRouteDoesNotExist() {
        ObjectProvider<TechSignalEmitter> noEmitter = mock(ObjectProvider.class);
        ObjectProvider<BuildProperties> noBuild = mock(ObjectProvider.class);
        MetricsController closed = new MetricsController(new MetricsProperties(" "),
                new TechMetricCollector(null), mock(AiGateway.class), new RateLimiter(), noEmitter,
                new ApplicationVersion(noBuild),
                new MetricSources(null, new SearchMetrics(), null, new MailMetrics(), new CspReportMetrics()));

        assertThatThrownBy(() -> closed.scrape("Bearer anything")).isInstanceOf(NotFoundException.class);
    }
}
