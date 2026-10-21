package com.serenity.forum.moderation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Eleventh pass of the security review (S-32): the report form answers with
 * an excerpt of the reported message, so it has to apply the same visibility
 * rule as the thread page. A message held in the quarantine —or one of a
 * thread the staff removed— cannot be read by complaining about its id.
 */
@TestPropertySource(properties = "serenity.moderation.quarantine-first-posts=2")
class ReportVisibilityFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Test
    void aHeldMessageCannotBeReadThroughTheReportForm() throws Exception {
        String newcomer = registerNamed("recienllegada");
        String newcomerToken = login(newcomer, PASSWORD);
        String curious = login(registerNamed("curiosa"), PASSWORD);
        String admin = login("admin", "Serenidad2026");
        long threadId = createThread(newcomerToken, "ansiedad", "Primer hilo retenido",
                "SECRETO-EN-CUARENTENA que nadie debe leer antes de la revisión.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, newcomerToken)).path("posts").path("items").path(0)
                .path("id").asLong();

        // Same 404 as the thread page; no report is created and nothing is quoted back.
        long openBefore = jsonOf(getAs("/api/reports?status=OPEN", admin)).path("totalElements").asLong();
        getAs("/api/threads/" + threadId, curious).andExpect(status().isNotFound());
        postAs("/api/reports", curious, "{\"postId\":" + postId + ",\"reason\":\"a ver qué dice\"}")
                .andExpect(status().isNotFound());
        getAs("/api/reports?status=OPEN", admin).andExpect(jsonPath("$.totalElements").value(openBefore));
        // Nor reacted to: a held message earns nothing and tells nobody.
        postAs("/api/posts/" + postId + "/react", curious, "{\"type\":\"LIKE\"}").andExpect(status().isNotFound());

        // The staff sees it and, once approved, anybody can report it as before.
        postAs("/api/moderation/quarantine/" + postId + "/approve", admin, "{}").andExpect(status().isNoContent());
        postAs("/api/reports", curious, "{\"postId\":" + postId + ",\"reason\":\"ahora sí\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.content.excerpt").value(
                        "SECRETO-EN-CUARENTENA que nadie debe leer antes de la revisión."));
    }

    @Test
    void aMessageOfARemovedThreadCannotBeReadEither() throws Exception {
        String author = login("piano_y_lluvia", "Serenidad2026");
        String curious = login(registerNamed("fisgona"), PASSWORD);
        String admin = login("admin", "Serenidad2026");
        long threadId = createThread(author, "desahogo", "Hilo que el equipo retira",
                "Contenido retirado por el equipo que no debe volver a verse.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, author)).path("posts").path("items").path(0)
                .path("id").asLong();
        deleteAs("/api/threads/" + threadId, admin).andExpect(status().is2xxSuccessful());

        postAs("/api/reports", curious, "{\"postId\":" + postId + ",\"reason\":\"a ver\"}")
                .andExpect(status().isNotFound());
    }
}
