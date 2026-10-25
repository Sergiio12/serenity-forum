package com.serenity.forum.observability;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.security.RateLimiter;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The browser's CSP violation reports reach the server without a session, in
 * both shapes, reduced to what explains them and never past the caps (B-81).
 */
class CspReportControllerTest extends BaseIntegrationTest {

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void anonymousReportsAreAcknowledgedAndCapped() throws Exception {
        String legacy = "{\"csp-report\":{\"document-uri\":\"http://foro/correo/verificar?token=SECRETO\","
                + "\"violated-directive\":\"script-src 'self'\",\"effective-directive\":\"script-src\","
                + "\"blocked-uri\":\"https://malo.example/x.js?k=1\",\"source-file\":\"http://foro/main.js\","
                + "\"line-number\":4,\"disposition\":\"enforce\"}}";
        mockMvc.perform(post("/api/csp-report").contentType("application/csp-report").content(legacy))
                .andExpect(status().isNoContent());

        String reporting = "[{\"type\":\"csp-violation\",\"age\":10,\"url\":\"http://foro/\",\"body\":"
                + "{\"documentURL\":\"http://foro/#frag\",\"effectiveDirective\":\"require-trusted-types-for\","
                + "\"blockedURL\":\"trusted-types-sink\",\"sourceFile\":\"http://foro/main.js\",\"lineNumber\":4,"
                + "\"disposition\":\"enforce\"}},{\"type\":\"deprecation\",\"body\":{}}]";
        mockMvc.perform(post("/api/csp-report").contentType("application/reports+json").content(reporting))
                .andExpect(status().isNoContent());

        // Not a report at all: acknowledged and dropped, never a 400 that would make the browser retry.
        mockMvc.perform(post("/api/csp-report").contentType("application/json").content("{\"hola\":1}"))
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/api/csp-report").contentType("application/json").content("no es json"))
                .andExpect(status().isNoContent());

        // Past the size cap it is not a report either.
        byte[] huge = ("{\"csp-report\":{\"blocked-uri\":\"" + "a".repeat(CspReportController.MAX_BODY_BYTES) + "\"}}")
                .getBytes(StandardCharsets.UTF_8);
        mockMvc.perform(post("/api/csp-report").contentType("application/csp-report").content(huge))
                .andExpect(status().isPayloadTooLarge());
    }

    @Test
    void parsingKeepsWhatExplainsTheViolationAndDropsWhatIdentifiesThePerson() {
        TechIncidentRecorder incidents = mock(TechIncidentRecorder.class);
        CspReportController controller = new CspReportController(objectMapper, new RateLimiter(), incidents,
                new CspReportMetrics());
        String legacy = "{\"csp-report\":{\"document-uri\":\"http://foro/correo/verificar?token=SECRETO#x\","
                + "\"violated-directive\":\"script-src 'self'\",\"blocked-uri\":\"https://malo.example/x.js?k=1\","
                + "\"source-file\":\"http://foro/main.js\",\"line-number\":4,\"disposition\":\"enforce\"}}";
        List<CspReportController.Violation> parsed = controller.parse(legacy.getBytes(StandardCharsets.UTF_8));
        assertThat(parsed).hasSize(1);
        CspReportController.Violation v = parsed.get(0);
        assertThat(v.directive()).isEqualTo("script-src 'self'"); // falls back to violated-directive
        assertThat(v.blocked()).isEqualTo("https://malo.example/x.js");
        assertThat(v.document()).isEqualTo("http://foro/correo/verificar");
        assertThat(v.line()).isEqualTo(4);

        // A batch never yields more than the cap, and control characters cannot forge log lines.
        StringBuilder batch = new StringBuilder("[");
        for (int i = 0; i < 9; i++) {
            batch.append(i == 0 ? "" : ",").append("{\"type\":\"csp-violation\",\"body\":{\"effectiveDirective\":"
                    + "\"img-src\\nFALSO WARN\",\"blockedURL\":\"https://x/").append(i).append("\"}}");
        }
        List<CspReportController.Violation> many = controller.parse(batch.append("]").toString()
                .getBytes(StandardCharsets.UTF_8));
        assertThat(many).hasSize(CspReportController.MAX_REPORTS_PER_BODY);
        assertThat(many.get(0).directive()).isEqualTo("img-src FALSO WARN");
        assertThat(controller.parse(null)).isEmpty();
        assertThat(controller.parse("[]".getBytes(StandardCharsets.UTF_8))).isEmpty();
    }

    @Test
    void everyReportBecomesATechnicalSignalWithoutTheQueryString() throws Exception {
        TechIncidentRecorder incidents = mock(TechIncidentRecorder.class);
        CspReportController controller = new CspReportController(objectMapper, new RateLimiter(), incidents,
                new CspReportMetrics());
        var request = new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/csp-report");
        request.addHeader("User-Agent", "Navegador/1.0");
        String legacy = "{\"csp-report\":{\"document-uri\":\"http://foro/t/4?x=1\","
                + "\"effective-directive\":\"script-src\",\"blocked-uri\":\"inline\"}}";
        assertThat(controller.receive(request, legacy.getBytes(StandardCharsets.UTF_8)).getStatusCode().value())
                .isEqualTo(204);
        verify(incidents).record(eq("WARN"), eq("csp"), eq("CSP: script-src ← inline"), any());
        verify(incidents).record(anyString(), anyString(), anyString(),
                org.mockito.ArgumentMatchers.argThat((String d) -> d.contains("documento=http://foro/t/4 ")
                        && !d.contains("x=1") && d.contains("agente=Navegador/1.0")));
    }

    @Test
    void theCounterNeverTakesALabelFromTheBody() throws Exception {
        CspReportMetrics metrics = new CspReportMetrics();
        CspReportController controller = new CspReportController(objectMapper, new RateLimiter(),
                mock(TechIncidentRecorder.class), metrics);
        var request = new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/csp-report");
        for (String directive : List.of("script-src 'self'", "require-trusted-types-for", "SCRIPT-SRC",
                "serie-inventada-1", "serie-inventada-2", "")) {
            String body = "{\"csp-report\":{\"violated-directive\":\"" + directive + "\",\"blocked-uri\":\"x\"}}";
            controller.receive(request, body.getBytes(StandardCharsets.UTF_8));
        }
        assertThat(metrics.reports()).containsOnlyKeys("script-src", "require-trusted-types-for", "other")
                .containsEntry("script-src", 2L).containsEntry("other", 3L);
        assertThat(CspReportMetrics.label(null)).isEqualTo("other");
    }

    @Test
    void theExpositionCarriesTheFamily() throws Exception {
        String report = "{\"csp-report\":{\"effective-directive\":\"img-src\",\"blocked-uri\":\"https://x/\"}}";
        mockMvc.perform(post("/api/csp-report").contentType("application/csp-report").content(report))
                .andExpect(status().isNoContent());
        String body = mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/metrics").header("Authorization", "Bearer test-metrics-token"))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).contains("# TYPE serenity_csp_reports_total counter")
                .contains("serenity_csp_reports_total{directive=\"img-src\"} ");
    }
}
