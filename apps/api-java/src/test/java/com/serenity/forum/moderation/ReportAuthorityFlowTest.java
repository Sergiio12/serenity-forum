package com.serenity.forum.moderation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Reports target the community, never the team: messages written by the
 * staff cannot be denounced, and nobody reports their own messages.
 */
class ReportAuthorityFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void memberMessagesCanBeReportedButNotTheTeamsNorYourOwn() throws Exception {
        String author = registerNamed("escritor");
        String authorToken = login(author, "Serenidad123");
        String reader = registerNamed("lector");
        String readerToken = login(reader, "Serenidad123");
        String staffToken = login("EquipoSerenidad", DEMO_PASSWORD);

        long threadId = createThread(authorToken, "habitos", "Hilo para probar denuncias",
                "Contenido del hilo de denuncias con espacio suficiente");
        postAs("/api/threads/" + threadId + "/posts", staffToken,
                "{\"content\":\"Respuesta oficial del equipo de moderacion\"}").andExpect(status().isCreated());
        postAs("/api/threads/" + threadId + "/posts", readerToken,
                "{\"content\":\"Respuesta normal de un miembro de la comunidad\"}").andExpect(status().isCreated());

        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        long staffPostId = 0;
        long readerPostId = 0;
        var items = detail.path("posts").path("items");
        for (var item : items) {
            if ("EquipoSerenidad".equals(item.path("author").path("username").asText())) {
                staffPostId = item.path("id").asLong();
            }
            if (reader.equals(item.path("author").path("username").asText())) {
                readerPostId = item.path("id").asLong();
            }
        }
        org.assertj.core.api.Assertions.assertThat(staffPostId).isNotZero();
        org.assertj.core.api.Assertions.assertThat(readerPostId).isNotZero();

        // Reporting the team is refused.
        postAs("/api/reports", readerToken, report(staffPostId))
                .andExpect(status().isBadRequest());

        // Reporting yourself is refused.
        postAs("/api/reports", readerToken, report(readerPostId))
                .andExpect(status().isBadRequest());

        // Reporting another member works and lands in the queue.
        postAs("/api/reports", authorToken, report(readerPostId))
                .andExpect(status().isCreated());
    }

    private String report(long postId) {
        return "{\"postId\":" + postId + ",\"reason\":\"Contenido inadecuado\",\"category\":\"OTROS\"}";
    }
}
