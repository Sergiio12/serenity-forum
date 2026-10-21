package com.serenity.forum.moderation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;

/**
 * What the moderation console sees while a message waits in the quarantine:
 * the headline counter, the queue item with its permalink keys, and the audit
 * entry the verdict leaves behind. Before this test the overview had no
 * quarantine counter at all, the queue item carried no keys and the verdict
 * was logged under a lowercase "post" type with the detail stuffed into the
 * label.
 */
class QuarantineOverviewFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final String TARGET_USER = "USUARIO";

    @Test
    void overviewCountsTheQuarantineAndTheVerdictIsAuditedLikeAnyMessageAction() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        long before = jsonOf(getAs("/api/moderation/overview", admin)).path("quarantined").asLong();

        // the filter puts the reply of a fresh account on hold (the test profile has no first-post threshold)
        postAs("/api/admin/word-filters", admin, "{\"pattern\":\"zarandajaresumen\",\"action\":\"QUARANTINE\"}")
                .andExpect(status().isCreated());
        String member = registerNamed("resumen");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo del contador de cuarentena",
                "Mensaje inicial sin nada que retener");
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Respuesta con zarandajaresumen dentro\",\"sensitiveContent\":true}")
                .andExpect(status().isCreated());

        JsonNode overview = jsonOf(getAs("/api/moderation/overview", admin));
        assertThat(overview.path("quarantined").asLong()).isEqualTo(before + 1);
        assertThat(overview.path("pending").asLong())
                .isEqualTo(overview.path("openReports").asLong() + overview.path("openAppeals").asLong()
                        + overview.path("quarantined").asLong());
        // the light endpoint the navigation polls agrees with the dashboard
        JsonNode pending = jsonOf(getAs("/api/moderation/pending-count", admin));
        assertThat(pending.path("count").asLong()).isEqualTo(overview.path("pending").asLong());
        assertThat(pending.path("reports").asLong()).isEqualTo(overview.path("openReports").asLong());
        assertThat(pending.path("appeals").asLong()).isEqualTo(overview.path("openAppeals").asLong());
        assertThat(pending.path("quarantined").asLong()).isEqualTo(overview.path("quarantined").asLong());
        getAs("/api/moderation/pending-count", memberToken).andExpect(status().isForbidden());

        // the queue item carries the keys the console needs to link the exact message
        JsonNode held = null;
        for (JsonNode item : jsonOf(getAs("/api/moderation/quarantine", admin))) {
            if (item.path("threadId").asLong() == threadId) {
                held = item;
            }
        }
        assertThat(held).isNotNull();
        assertThat(held.path("postKey").asText()).isNotBlank();
        assertThat(held.path("threadKey").asText()).isNotBlank();
        assertThat(held.path("sensitiveContent").asBoolean()).isTrue();
        assertThat(held.path("author").path("username").asText()).isEqualTo(member);

        long postId = held.path("postId").asLong();
        postAs("/api/moderation/quarantine/" + postId + "/approve", admin, null).andExpect(status().isNoContent());

        assertThat(jsonOf(getAs("/api/moderation/overview", admin)).path("quarantined").asLong()).isEqualTo(before);

        JsonNode approved = jsonOf(getAs("/api/moderation/log?action=POST_APPROVED&size=5", admin))
                .path("items").get(0);
        assertThat(approved.path("targetType").asText()).isEqualTo("MENSAJE");
        assertThat(approved.path("targetLabel").asText()).isEqualTo("Mensaje #" + postId + " de " + member);
        assertThat(approved.path("detail").asText()).contains("Aprobado desde la cuarentena")
                .contains("Hilo del contador de cuarentena");
    }

    @Test
    void staffNotesShowUpInTheMemberHistoryLikeTheSanctions() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("anotado");

        postAs("/api/moderation/users/" + member + "/notes", admin, "{\"note\":\"Cuenta que vigilar de cerca\"}")
                .andExpect(status().isOk());
        postAs("/api/moderation/users/" + member + "/warn", admin,
                "{\"reason\":\"Tono agresivo en el hilo\",\"points\":1}").andExpect(status().isOk());

        JsonNode history = jsonOf(getAs("/api/moderation/users/" + member + "/history", admin));
        assertThat(history).extracting(entry -> entry.path("action").asText())
                .containsExactly("WARN", "MEMBER_NOTE");
        assertThat(history).allSatisfy(entry ->
                assertThat(entry.path("targetType").asText()).isEqualTo(TARGET_USER));
    }
}
