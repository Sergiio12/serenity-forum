package com.serenity.forum.moderation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import com.serenity.forum.support.BaseIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * Private staff notes about members and the filtered audit trail.
 */
class MemberNotesFlowTest extends BaseIntegrationTest {

    @Test
    void staffNotesArePrivateAuditedAndDeletableByTheirAuthor() throws Exception {
        String target = registerNamed("notetarget");
        String staff = login("admin", "Serenidad2026");
        String stranger = registerNamed("notestranger");
        String strangerToken = login(stranger, "Serenidad123");

        // a regular member cannot read the notes of anybody
        getAs("/api/moderation/users/" + target + "/notes", strangerToken)
                .andExpect(status().isForbidden());

        // staff adds two notes
        postAs("/api/moderation/users/" + target + "/notes", staff,
                "{\"note\":\"Patrón de tono agresivo en desahogo.\"}").andExpect(status().isOk());
        postAs("/api/moderation/users/" + target + "/notes", staff,
                "{\"note\":\"Acordó bajar el ritmo tras conversación.\"}").andExpect(status().isOk());

        JsonNode notes = jsonOf(getAs("/api/moderation/users/" + target + "/notes", staff));
        assertThat(notes.size()).isEqualTo(2);
        assertThat(notes.get(0).path("note").asText()).isEqualTo("Acordó bajar el ritmo tras conversación.");
        assertThat(notes.get(0).path("authorUsername").asText()).isEqualTo("admin");

        long noteId = notes.get(1).path("id").asLong();
        deleteAs("/api/moderation/notes/" + noteId, staff).andExpect(status().isOk());

        JsonNode after = jsonOf(getAs("/api/moderation/users/" + target + "/notes", staff));
        assertThat(after.size()).isEqualTo(1);

        // anonymous never sees them
        getAs("/api/moderation/users/" + target + "/notes", null).andExpect(status().isUnauthorized());
    }

    @Test
    void auditTrailFiltersByModerator() throws Exception {
        String memberName = registerNamed("auditfilter");
        String member = login(memberName, "Serenidad123");
        long threadId = createThread(member, "habitos", "Hilo para filtro de auditoria", "Cuerpo del hilo.");
        String staff = login("admin", "Serenidad2026");
        postAs("/api/threads/" + threadId + "/moderate", staff,
                "{\"sticky\":true,\"locked\":false}").andExpect(status().isOk());

        String other = registerNamed("auditother");
        String otherToken = login(other, "Serenidad123");
        long otherThread = createThread(otherToken, "desahogo", "Otro hilo para auditoria", "Cuerpo otro.");
        postAs("/api/threads/" + otherThread + "/moderate", staff,
                "{\"sticky\":false,\"locked\":true}").andExpect(status().isOk());

        JsonNode unfiltered = jsonOf(getAs("/api/moderation/log?size=30", staff));
        assertThat(unfiltered.path("totalElements").asLong()).isGreaterThanOrEqualTo(2);

        JsonNode byModerator = jsonOf(getAs("/api/moderation/log?size=30&moderator=admin", staff));
        assertThat(byModerator.path("totalElements").asLong()).isGreaterThanOrEqualTo(2);
        for (JsonNode entry : byModerator.path("items")) {
            assertThat(entry.path("moderatorUsername").asText()).isEqualTo("admin");
        }

        JsonNode byAction = jsonOf(getAs("/api/moderation/log?size=30&action=STICKY_THREAD", staff));
        for (JsonNode entry : byAction.path("items")) {
            assertThat(entry.path("action").asText()).isEqualTo("STICKY_THREAD");
        }

        getAs("/api/moderation/log?action=NO_EXISTE", staff).andExpect(status().isBadRequest());

        // el hilo de auditoría no debe quedar fijado: otros tests comparten
        // la categoría «habitos» y esperan un orden limpio
        postAs("/api/threads/" + threadId + "/moderate", staff,
                "{\"sticky\":false,\"locked\":false}").andExpect(status().isOk());
    }
}
