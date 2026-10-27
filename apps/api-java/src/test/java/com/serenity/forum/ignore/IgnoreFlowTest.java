package com.serenity.forum.ignore;

import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the ignored-member flow: ignoring collapses a
 * member's messages for the ignorer only, staff cannot be ignored.
 */
class IgnoreFlowTest extends BaseIntegrationTest {

    @Autowired
    private UserRepository users;

    @Autowired
    private UserIgnoreRepository ignores;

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

    @Test
    void aMemberIgnoresFiveHundredPeopleAtMostAndUndoingOneMakesRoom() throws Exception {
        String member = registerNamed("murallas");
        String token = login(member, "Serenidad123");
        ForumUser ignorer = users.findByUsernameIgnoreCase(member).orElseThrow();
        String suffix = Long.toString(System.nanoTime() % 1_000_000, 36);
        String first = null;
        for (int i = 0; i < IgnoreService.MAX_IGNORED_MEMBERS; i++) {
            ForumUser shutOut = new ForumUser();
            shutOut.setUsername("ig" + suffix + i);
            shutOut.setEmail("ig-" + suffix + "-" + i + "@example.invalid");
            shutOut.setPasswordHash("x");
            users.save(shutOut);
            if (first == null) {
                first = shutOut.getUsername();
            }
            UserIgnore relationship = new UserIgnore();
            relationship.setIgnorer(ignorer);
            relationship.setIgnored(shutOut);
            ignores.save(relationship);
        }
        String oneMore = registerNamed("unomas");

        mockMvc.perform(put("/api/members/" + oneMore + "/ignore").header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("el máximo")));

        deleteAs("/api/members/" + first + "/ignore", token).andExpect(status().isNoContent());
        mockMvc.perform(put("/api/members/" + oneMore + "/ignore").header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }
}
