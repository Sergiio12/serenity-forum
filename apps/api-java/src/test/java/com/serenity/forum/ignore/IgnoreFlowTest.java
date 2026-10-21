package com.serenity.forum.ignore;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the ignored-member flow: ignoring collapses a
 * member's messages for the ignorer only, staff cannot be ignored.
 */
class IgnoreFlowTest extends BaseIntegrationTest {

    @Test
    void ignoringHidesOnlyForTheIgnorerAndCanBeUndone() throws Exception {
        String author = registerNamed("noisy");
        String authorToken = login(author, "Serenidad123");
        String viewer = registerNamed("calm");
        String viewerToken = login(viewer, "Serenidad123");
        long threadId = createThread(authorToken, "desahogo",
                "Hilo de un miembro que será ignorado",
                "Escribo un mensaje que el visor preferirá no leer");
        long postId = jsonOf(getAs("/api/threads/" + threadId, viewerToken))
                .path("posts").path("items").get(0).path("id").asLong();

        // Guardrails: no self-ignores, no ignoring the staff.
        mockMvc.perform(put("/api/members/" + viewer + "/ignore")
                        .header("Authorization", "Bearer " + viewerToken))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/members/EquipoSerenidad/ignore")
                        .header("Authorization", "Bearer " + viewerToken))
                .andExpect(status().isBadRequest());

        // Ignoring flags the messages only for the ignorer.
        mockMvc.perform(put("/api/members/" + author + "/ignore")
                        .header("Authorization", "Bearer " + viewerToken))
                .andExpect(status().isNoContent());

        getAs("/api/threads/" + threadId, viewerToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.posts.items[0].ignoredByViewer").value(true));
        getAs("/api/threads/" + threadId, authorToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.posts.items[0].ignoredByViewer").value(false));

        // The profile reflects the state and the list shows the ignored member.
        getAs("/api/members/" + author, viewerToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.viewerIgnores").value(true));
        getAs("/api/members/me/ignored", viewerToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].username").value(author));

        // Undoing the ignore restores visibility.
        mockMvc.perform(delete("/api/members/" + author + "/ignore")
                        .header("Authorization", "Bearer " + viewerToken))
                .andExpect(status().isNoContent());
        getAs("/api/members/" + author, viewerToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.viewerIgnores").value(false));
        getAs("/api/members/me/ignored", viewerToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }
}
