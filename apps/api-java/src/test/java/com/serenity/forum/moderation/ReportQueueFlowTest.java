package com.serenity.forum.moderation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import com.serenity.forum.support.BaseIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * The moderation queue as a working tool: the reported content travels with the
 * complaint, several complaints can be closed at once, and the staff dossier of
 * the author is one request away.
 */
class ReportQueueFlowTest extends BaseIntegrationTest {

    @org.springframework.beans.factory.annotation.Autowired
    private ModerationLogRepository moderationLog;


    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void theQueueCarriesTheReportedContentAndItsAuthor() throws Exception {
        String author = registerNamed("autordenunciado");
        String authorToken = login(author, "Serenidad123");
        String reporter = registerNamed("denunciaco");
        String reporterToken = login(reporter, "Serenidad123");
        String staff = login("admin", DEMO_PASSWORD);

        long threadId = createThread(authorToken, "desahogo", "Hilo con contenido denunciable",
                "Mensaje inicial del hilo de prueba");

        JsonNode shortReply = jsonOf(postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"Primera linea\\n\\n   segunda    linea con espacios\"}"));
        long shortPostId = shortReply.path("id").asLong();
        // The answer to the reporter already names the content: it used to come
        // back as «content deleted» because the read-only id was still null.
        JsonNode filed = jsonOf(postAs("/api/reports", reporterToken, report(shortPostId, "motivo-" + author))
                .andExpect(status().isCreated()));
        assertThat(filed.path("postId").asLong()).isEqualTo(shortPostId);
        assertThat(filed.path("threadId").asLong()).isEqualTo(threadId);
        assertThat(filed.path("contextType").asText()).isEqualTo("HILO");
        assertThat(filed.path("content").path("authorUsername").asText()).isEqualTo(author);

        JsonNode longReply = jsonOf(postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"" + "abcdefghij".repeat(60) + "\"}"));
        postAs("/api/reports", reporterToken, report(longReply.path("id").asLong(), "largo-" + author))
                .andExpect(status().isCreated());

        JsonNode queue = jsonOf(getAs("/api/reports?size=100", staff));
        JsonNode shortReport = find(queue.path("items"), "motivo-" + author);
        assertThat(shortReport).isNotNull();
        assertThat(shortReport.path("postId").asLong()).isEqualTo(shortPostId);
        assertThat(shortReport.path("content").path("authorUsername").asText()).isEqualTo(author);
        assertThat(shortReport.path("content").path("excerpt").asText())
                .isEqualTo("Primera linea segunda linea con espacios");
        assertThat(shortReport.path("content").path("sensitive").asBoolean()).isFalse();
        assertThat(shortReport.path("content").path("createdAt").isMissingNode()).isFalse();

        // a body longer than the inline limit is cut and marked with an ellipsis
        JsonNode longReport = find(queue.path("items"), "largo-" + author);
        assertThat(longReport).isNotNull();
        String excerpt = longReport.path("content").path("excerpt").asText();
        assertThat(excerpt).hasSize(321).startsWith("abcdefghij").endsWith("…");
    }

    @Test
    void aBulkVerdictClosesOpenReportsAndSkipsTheRest() throws Exception {
        String author = registerNamed("autorlote");
        String authorToken = login(author, "Serenidad123");
        String reporter = registerNamed("denunciantelote");
        String reporterToken = login(reporter, "Serenidad123");
        String staff = login("admin", DEMO_PASSWORD);

        long threadId = createThread(authorToken, "habitos", "Hilo para el cierre por lotes",
                "Mensaje inicial del lote");
        long first = reportOf(authorToken, reporterToken, threadId, "lote-uno-" + author);
        long second = reportOf(authorToken, reporterToken, threadId, "lote-dos-" + author);
        long third = reportOf(authorToken, reporterToken, threadId, "lote-tres-" + author);

        // one of them is reviewed on its own, so the batch must skip it
        postAs("/api/reports/" + first + "/resolve", staff, "{\"note\":\"revisada a mano\"}")
                .andExpect(status().isOk());

        // duplicates are collapsed and an unknown id is skipped, never an error
        JsonNode result = jsonOf(postAs("/api/reports/bulk", staff,
                "{\"ids\":[" + first + "," + second + "," + third + "," + second + ",987654321],"
                        + "\"action\":\"RESOLVE\",\"note\":\"cierre por lote\"}"));
        assertThat(result.path("requested").asInt()).isEqualTo(4);
        assertThat(result.path("processed").asInt()).isEqualTo(2);
        assertThat(result.path("skipped").asInt()).isEqualTo(2);

        JsonNode queue = jsonOf(getAs("/api/reports?size=100", staff));
        assertThat(find(queue.path("items"), "lote-dos-" + author).path("status").asText()).isEqualTo("RESOLVED");
        assertThat(find(queue.path("items"), "lote-tres-" + author).path("status").asText()).isEqualTo("RESOLVED");
        assertThat(find(queue.path("items"), "lote-dos-" + author).path("resolutionNote").asText())
                .isEqualTo("cierre por lote");

        // every verdict leaves its own audit entry
        JsonNode log = jsonOf(getAs("/api/moderation/log?action=RESOLVE_REPORT&size=50", staff));
        assertThat(targetLabels(log)).contains("Denuncia #" + second, "Denuncia #" + third);

        // a second batch over the same ids finds nothing left to close
        JsonNode again = jsonOf(postAs("/api/reports/bulk", staff,
                "{\"ids\":[" + first + "," + second + "," + third + "],\"action\":\"DISMISS\"}"));
        assertThat(again.path("processed").asInt()).isZero();
        assertThat(again.path("skipped").asInt()).isEqualTo(3);
    }

    @Test
    void bulkVerdictsAreValidatedAndReservedToTheStaff() throws Exception {
        String staff = login("admin", DEMO_PASSWORD);
        String member = registerNamed("forasterolote");
        String memberToken = login(member, "Serenidad123");

        postAs("/api/reports/bulk", staff, "{\"ids\":[],\"action\":\"RESOLVE\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/reports/bulk", staff, "{\"ids\":[1,2],\"action\":\"ARCHIVE\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/reports/bulk", staff, "{\"ids\":[" + "1,".repeat(51) + "1],\"action\":\"RESOLVE\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/reports/bulk", memberToken, "{\"ids\":[1],\"action\":\"RESOLVE\"}")
                .andExpect(status().isForbidden());
        postAs("/api/reports/bulk", null, "{\"ids\":[1],\"action\":\"RESOLVE\"}")
                .andExpect(status().isUnauthorized());
    }

    @Test
    void theMemberDossierGathersEveryStaffFact() throws Exception {
        String target = registerNamed("contexto");
        String targetToken = login(target, "Serenidad123");
        String other = registerNamed("vecinocontexto");
        String otherToken = login(other, "Serenidad123");
        String staff = login("admin", DEMO_PASSWORD);

        getAs("/api/moderation/users/" + target + "/context", targetToken).andExpect(status().isForbidden());
        getAs("/api/moderation/users/" + target + "/context", null).andExpect(status().isUnauthorized());
        getAs("/api/moderation/users/no_existe_nadie/context", staff).andExpect(status().isNotFound());

        JsonNode clean = jsonOf(getAs("/api/moderation/users/" + target + "/context", staff));
        assertThat(clean.path("username").asText()).isEqualTo(target);
        assertThat(clean.path("staff").asBoolean()).isFalse();
        assertThat(clean.path("warningPoints").asLong()).isZero();
        assertThat(clean.path("contentReports").asLong()).isZero();
        assertThat(clean.path("banned").asBoolean()).isFalse();

        postAs("/api/moderation/users/" + target + "/warn", staff, "{\"reason\":\"tono\",\"points\":3}")
                .andExpect(status().isOk());
        postAs("/api/moderation/users/" + target + "/notes", staff, "{\"note\":\"contexto de prueba\"}")
                .andExpect(status().isOk());

        long ownThread = createThread(targetToken, "desahogo", "Hilo del miembro con contexto",
                "Mensaje inicial del contexto");
        long ownPost = jsonOf(postAs("/api/threads/" + ownThread + "/posts", targetToken,
                "{\"content\":\"respuesta del miembro\"}")).path("id").asLong();
        postAs("/api/reports", otherToken, report(ownPost, "contexto-" + target)).andExpect(status().isCreated());

        long otherThread = createThread(otherToken, "desahogo", "Otro hilo para el contexto",
                "Mensaje inicial del vecino");
        long otherPost = jsonOf(postAs("/api/threads/" + otherThread + "/posts", otherToken,
                "{\"content\":\"respuesta del vecino\"}")).path("id").asLong();
        postAs("/api/reports", targetToken, report(otherPost, "contexto-inverso-" + target))
                .andExpect(status().isCreated());

        JsonNode enriched = jsonOf(getAs("/api/moderation/users/" + target + "/context", staff));
        assertThat(enriched.path("warningPoints").asLong()).isEqualTo(3);
        assertThat(enriched.path("warningCount").asLong()).isEqualTo(1);
        assertThat(enriched.path("noteCount").asLong()).isEqualTo(1);
        assertThat(enriched.path("contentReports").asLong()).isEqualTo(1);
        assertThat(enriched.path("openContentReports").asLong()).isEqualTo(1);
        assertThat(enriched.path("reportsFiled").asLong()).isEqualTo(1);

        // sanctions show up too, and are lifted again so the account stays usable
        postAs("/api/moderation/users/" + target + "/mute", staff, "{\"hours\":24,\"reason\":\"pausa\"}")
                .andExpect(status().isNoContent());
        postAs("/api/moderation/users/" + target + "/ban", staff,
                "{\"reason\":\"normas\",\"durationSeconds\":3600}").andExpect(status().isOk());
        JsonNode sanctioned = jsonOf(getAs("/api/moderation/users/" + target + "/context", staff));
        assertThat(sanctioned.path("muted").asBoolean()).isTrue();
        assertThat(sanctioned.path("banned").asBoolean()).isTrue();
        assertThat(sanctioned.path("bannedUntil").asText()).isNotBlank();
        postAs("/api/moderation/users/" + target + "/unban", staff, null).andExpect(status().isOk());
        postAs("/api/moderation/users/" + target + "/unmute", staff, null).andExpect(status().isNoContent());
    }

    /** Files a report about a fresh reply of the author and returns its id. */
    private long reportOf(String authorToken, String reporterToken, long threadId, String reason) throws Exception {
        long postId = jsonOf(postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"respuesta para " + reason + "\"}")).path("id").asLong();
        return jsonOf(postAs("/api/reports", reporterToken, report(postId, reason))).path("id").asLong();
    }

    private String report(long postId, String reason) {
        return "{\"postId\":" + postId + ",\"reason\":\"" + reason + "\",\"category\":\"OTROS\"}";
    }

    private JsonNode find(JsonNode items, String reason) {
        for (JsonNode item : items) {
            if (reason.equals(item.path("reason").asText())) {
                return item;
            }
        }
        return null;
    }

    private java.util.List<String> targetLabels(JsonNode log) {
        java.util.List<String> labels = new java.util.ArrayList<>();
        for (JsonNode entry : log.path("items")) {
            labels.add(entry.path("targetLabel").asText());
        }
        return labels;
    }


    @Test
    void moderationActionsLandInTheModerationLog() throws Exception {
        String author = registerNamed("autordiario");
        String authorToken = login(author, "Serenidad123");
        String reporter = registerNamed("denunciodia");
        String reporterToken = login(reporter, "Serenidad123");
        String staff = login("admin", DEMO_PASSWORD);

        long threadId = createThread(authorToken, "desahogo", "Hilo para el diario unificado",
                "Mensaje inicial del hilo del diario");
        long reportId = reportOf(authorToken, reporterToken, threadId, "diario-" + author);

        var result = postAs("/api/reports/" + reportId + "/resolve", staff,
                "{\"note\":\"revisada para el diario\"}").andExpect(status().isOk()).andReturn();
        String rid = result.getResponse().getHeader("X-Request-Id");
        assertThat(rid).isNotBlank();

        // El cierre deja su marca en el registro de moderación, que es la copia
        // canónica: el espejo que había en el diario unificado ya no existe.
        // Se filtra en la consulta y no recorriendo las entidades: getModerator()
        // es un proxy perezoso y tocarlo fuera de transacción revienta.
        boolean moderationLane = !moderationLog
                .search(null, "admin", org.springframework.data.domain.PageRequest.of(0, 10))
                .isEmpty();
        assertThat(moderationLane)
                .as("el cierre de la denuncia debería quedar en el registro de moderación")
                .isTrue();
    }
}
