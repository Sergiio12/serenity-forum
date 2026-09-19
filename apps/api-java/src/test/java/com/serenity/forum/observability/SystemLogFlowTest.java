package com.serenity.forum.observability;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;

/**
 * Detection, persistence and review of platform incidents.
 */
class SystemLogFlowTest extends BaseIntegrationTest {

    @Autowired
    private SystemLogRepository systemLogRepository;

    @Autowired
    private SystemLogService systemLogService;

    @Test
    void adminSeesStatsFiltersResolvesAndMemberIsRejected() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String member = registerNamed("logmember");
        String memberToken = login(member, "Password123");

        // seed three incidents of different severity and origin
        systemLogService.record(new SystemLogDtos.SystemLogEvent("ERROR", "api",
                "NullPointerException: fallo simulado", "java.lang.NullPointerException: fallo simulado",
                member, "/api/threads", "POST", 500));
        systemLogService.record(new SystemLogDtos.SystemLogEvent("WARN", "security",
                "Acceso anónimo a zona protegida — /api/moderation/log", null, null,
                "/api/moderation/log", "GET", 401));
        systemLogService.record(new SystemLogDtos.SystemLogEvent("WARN", "security",
                "RateLimitException: demasiados intentos", null, member, "/api/auth/login", "POST",
                429));

        // a regular member can never read the system log
        getAs("/api/system/logs", memberToken).andExpect(status().isForbidden());
        getAs("/api/system/logs/stats", memberToken).andExpect(status().isForbidden());

        // dashboard counts what was just seeded
        JsonNode stats = jsonOf(getAs("/api/system/logs/stats", admin));
        assertThat(stats.path("open").asLong()).isGreaterThanOrEqualTo(3);
        assertThat(stats.path("errors24h").asLong()).isGreaterThanOrEqualTo(1);
        assertThat(stats.path("sources").toString()).contains("security");

        // filter by level ERROR returns exactly the seeded error
        org.springframework.test.web.servlet.MvcResult errorResult = getAs("/api/system/logs?level=ERROR", admin)
                .andExpect(status().isOk()).andReturn();
        JsonNode errors = objectMapper.readTree(errorResult.getResponse().getContentAsString());
        assertThat(errors.path("totalElements").asLong())
                .as("payload: %s", errorResult.getResponse().getContentAsString())
                .isGreaterThanOrEqualTo(1);
        JsonNode first = errors.path("items").get(0);
        assertThat(first.path("level").asText()).isEqualTo("ERROR");
        assertThat(first.path("httpStatus").asInt()).isEqualTo(500);
        assertThat(first.path("detail").asText()).contains("NullPointerException");
        assertThat(first.path("username").asText()).isEqualTo(member);
        long errorId = first.path("id").asLong();

        // filter by source security returns only security incidents
        JsonNode security = jsonOf(getAs("/api/system/logs?source=security", admin));
        assertThat(security.path("totalElements").asLong()).isGreaterThanOrEqualTo(2);

        // open-only filter keeps unresolved incidents
        JsonNode open = jsonOf(getAs("/api/system/logs?openOnly=true", admin));
        long openBefore = open.path("totalElements").asLong();
        assertThat(openBefore).isGreaterThanOrEqualTo(3);

        // resolve one incident, it disappears from the open list
        postAs("/api/system/logs/" + errorId + "/resolve", admin, "").andExpect(status().isOk());
        JsonNode openAfter = jsonOf(getAs("/api/system/logs?openOnly=true", admin));
        assertThat(openAfter.path("totalElements").asLong()).isEqualTo(openBefore - 1);

        // close the rest in bulk; nothing remains open
        JsonNode bulk = jsonOf(postAs("/api/system/logs/resolve-all", admin, ""));
        assertThat(bulk.path("resolved").asInt()).isGreaterThanOrEqualTo(2);
        JsonNode empty = jsonOf(getAs("/api/system/logs?openOnly=true", admin));
        assertThat(empty.path("totalElements").asLong()).isEqualTo(0);

        // unknown incident
        postAs("/api/system/logs/999999/resolve", admin, "").andExpect(status().isNotFound());
    }

    @Test
    void recordingNeverThrowsAndTrimsHugePayloads() {
        systemLogService.record(new SystemLogDtos.SystemLogEvent("ERROR", "api", "x".repeat(2000),
                "y".repeat(9000), "z".repeat(100), "/".repeat(600), "TOOLONGMETHOD", 500));
        SystemLog saved = systemLogRepository.findAll().stream()
                .filter(entry -> entry.getHttpStatus() != null && entry.getHttpStatus() == 500
                        && entry.getMessage().startsWith("xxx"))
                .reduce((first, second) -> second).orElseThrow();
        assertThat(saved.getMessage().length()).isLessThanOrEqualTo(500);
        assertThat(saved.getDetail().length()).isLessThanOrEqualTo(4000);
        assertThat(saved.getPath().length()).isLessThanOrEqualTo(300);
        assertThat(saved.getHttpMethod()).isEqualTo("TOOLONGMET");
    }



    @Test
    void resolvingIncidentsLeavesAnAuditTrail() throws Exception {
        String admin = login("admin", "Serenidad2026");

        systemLogService.record(new SystemLogDtos.SystemLogEvent("ERROR", "api",
                "Incidente para auditar su resolución", null, null, "/api/audit-path", "GET", 500));
        JsonNode errors = jsonOf(getAs("/api/system/logs?level=ERROR", admin));
        long incidentId = errors.path("items").get(0).path("id").asLong();

        postAs("/api/system/logs/" + incidentId + "/resolve", admin, "").andExpect(status().isOk());

        JsonNode audit = jsonOf(getAs("/api/admin/audit?page=0&size=30", admin));
        boolean resolvedEntry = false;
        for (JsonNode entry : audit.path("items")) {
            if ("systemlog_resolved".equals(entry.path("action").asText())
                    && "admin".equals(entry.path("actor").asText())
                    && entry.path("detail").asText().contains("#" + incidentId)) {
                resolvedEntry = true;
            }
        }
        assertThat(resolvedEntry).as("payload: %s", audit).isTrue();
    }
}
