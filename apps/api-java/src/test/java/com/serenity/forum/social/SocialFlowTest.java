package com.serenity.forum.social;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import com.fasterxml.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the social graph: follows, mentions and the staff
 * warning system.
 */
class SocialFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void followAddsCountsNotifiesAndCanBeUndone() throws Exception {
        String follower = registerNamed("follower");
        String followed = registerNamed("followed");
        String followerToken = login(follower, "Serenidad123");
        String followedToken = login(followed, "Serenidad123");

        postAs("/api/members/" + followed + "/follow", followerToken, null)
                .andExpect(status().isCreated());

        postAs("/api/members/" + followed + "/follow", followerToken, null)
                .andExpect(status().isConflict());

        postAs("/api/members/" + follower + "/follow", followerToken, "")
                .andExpect(status().isBadRequest());

        JsonNode profile = jsonOf(getAs("/api/members/" + followed, followerToken));
        assertThat(profile.path("followersCount").asLong()).isEqualTo(1);
        assertThat(profile.path("viewerFollows").asBoolean()).isTrue();

        JsonNode notifications = jsonOf(getAs("/api/notifications", followedToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("FOLLOW");

        mockMvc.perform(delete("/api/members/" + followed + "/follow")
                        .header("Authorization", "Bearer " + followerToken))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/members/" + followed + "/follow")
                        .header("Authorization", "Bearer " + followerToken))
                .andExpect(status().isNotFound());

        JsonNode after = jsonOf(getAs("/api/members/" + followed, followerToken));
        assertThat(after.path("followersCount").asLong()).isEqualTo(0);
        assertThat(after.path("viewerFollows").asBoolean()).isFalse();
    }

    @Test
    void mentionsInsideRepliesAndWallsNotifyTheMentionedMember() throws Exception {
        String author = registerNamed("quoter");
        String mentioned = registerNamed("celebrity");
        String authorToken = login(author, "Serenidad123");
        String mentionedToken = login(mentioned, "Serenidad123");

        long threadId = createThread(authorToken, "desahogo", "Menciones en el hilo",
                "Un hilo para probar las menciones");
        postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"@" + mentioned + " ¿qué opinas de esto?\"}")
                .andExpect(status().isCreated());

        JsonNode notifications = jsonOf(getAs("/api/notifications", mentionedToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("MENTION");

        postAs("/api/members/" + mentioned + "/wall", authorToken,
                "{\"body\":\"Saludando el muro de @" + mentioned + "\"}")
                .andExpect(status().isCreated());
    }

    @Test
    void warningsRequirePermissionNotifyAndLandInTheConsole() throws Exception {
        String warned = registerNamed("warned");
        String warnedToken = login(warned, "Serenidad123");
        String admin = demoToken("admin");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + warned + "/warn", staff,
                "{\"reason\":\"Tono desagradable con otro miembro\",\"points\":3}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.points").value(3))
                .andExpect(jsonPath("$.username").value(warned));

        postAs("/api/moderation/users/" + warned + "/warn", staff,
                "{\"reason\":\"\",\"points\":1}")
                .andExpect(status().isBadRequest());

        String member = registerNamed("cannotwarn");
        postAs("/api/moderation/users/" + warned + "/warn", login(member, "Serenidad123"),
                "{\"reason\":\"intento de miembro\",\"points\":1}")
                .andExpect(status().isForbidden());

        getAs("/api/moderation/users/" + warned + "/warnings", admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].reason").value("Tono desagradable con otro miembro"));

        getAs("/api/moderation/warnings", admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].username").value(warned));

        JsonNode notifications = jsonOf(getAs("/api/notifications", warnedToken));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("WARNING");
    }

    private String demoToken(String username) throws Exception {
        return login(username, DEMO_PASSWORD);
    }
}
