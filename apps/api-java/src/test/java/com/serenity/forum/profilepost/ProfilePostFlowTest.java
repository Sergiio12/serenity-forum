package com.serenity.forum.profilepost;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the profile wall: public writing, likes, deletion
 * permissions and moderation rules.
 */
class ProfilePostFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void deliversWallPostsAndTracksLikes() throws Exception {
        String owner = registerNamed("wallowner");
        String author = registerNamed("wallauthor");
        String authorToken = login(author, "Serenidad123");

        var created = jsonOf(postAs("/api/members/" + owner + "/wall", authorToken,
                "{\"body\":\"¡Bienvenido al foro! Pasa por presentaciones cuando quieras.\"}"));
        long postId = created.path("id").asLong();
        assertThat(created.path("author").path("username").asText()).isEqualTo(author);
        assertThat(created.path("likeCount").asLong()).isZero();

        var notifications = jsonOf(getAs("/api/notifications", login(owner, "Serenidad123")));
        assertThat(notifications.path("items").get(0).path("type").asText()).isEqualTo("PROFILE_POST");

        var anonymousWall = jsonOf(getAs("/api/members/" + owner + "/wall", null));
        assertThat(anonymousWall.path("items").get(0).path("body").asText()).contains("Bienvenido al foro");
        assertThat(anonymousWall.path("items").get(0).path("likedByMe").asBoolean()).isFalse();

        var liked = jsonOf(postAs("/api/profile-posts/" + postId + "/like", authorToken, null));
        assertThat(liked.path("likeCount").asLong()).isEqualTo(1);
        assertThat(liked.path("likedByMe").asBoolean()).isTrue();

        var unliked = jsonOf(postAs("/api/profile-posts/" + postId + "/like", authorToken, null));
        assertThat(unliked.path("likeCount").asLong()).isZero();
        assertThat(unliked.path("likedByMe").asBoolean()).isFalse();

        var wall = jsonOf(getAs("/api/members/" + owner + "/wall", null));
        assertThat(wall.path("totalElements").asLong()).isEqualTo(1);
    }

    @Test
    void profileStatusIsOnlyWhatTheMemberWroteOnTheirOwnWall() throws Exception {
        String owner = registerNamed("statusowner");
        String ownerToken = login(owner, "Serenidad123");
        String visitor = registerNamed("statusvisitor");
        String visitorToken = login(visitor, "Serenidad123");

        // A visitor's greeting must not become the member's status line.
        postAs("/api/members/" + owner + "/wall", visitorToken,
                "{\"body\":\"¡Bienvenida! Un abrazo grande de parte de todos.\"}")
                .andExpect(status().isCreated());
        var greetedOnly = jsonOf(getAs("/api/members/" + owner, null));
        assertThat(greetedOnly.path("status").isNull()).isTrue();

        // The member's own words do.
        postAs("/api/members/" + owner + "/wall", ownerToken,
                "{\"body\":\"Hoy toca descansar y beber agua.\"}")
                .andExpect(status().isCreated());
        var withStatus = jsonOf(getAs("/api/members/" + owner, null));
        assertThat(withStatus.path("status").path("message").asText()).isEqualTo("Hoy toca descansar y beber agua.");

        // A later visitor post does not replace it either.
        postAs("/api/members/" + owner + "/wall", visitorToken,
                "{\"body\":\"Qué buen plan, descansa mucho.\"}")
                .andExpect(status().isCreated());
        var still = jsonOf(getAs("/api/members/" + owner, null));
        assertThat(still.path("status").path("message").asText()).isEqualTo("Hoy toca descansar y beber agua.");
    }

    @Test
    void silenceBlocksWritingAndDeletionRespectsPermissions() throws Exception {
        String owner = registerNamed("wallowner2");
        String author = registerNamed("wallauthor2");
        String authorToken = login(author, "Serenidad123");
        String outsider = registerNamed("walloutsider");
        String outsiderToken = login(outsider, "Serenidad123");
        String staff = login("EquipoSerenidad", DEMO_PASSWORD);

        var created = jsonOf(postAs("/api/members/" + owner + "/wall", authorToken,
                "{\"body\":\"Mensaje pendiente de revisión.\"}"));
        long postId = created.path("id").asLong();

        postAs("/api/moderation/users/" + author + "/mute", staff, "{\"hours\":1,\"reason\":\"Faltas\"}")
                .andExpect(status().isNoContent());
        postAs("/api/members/" + owner + "/wall", authorToken, "{\"body\":\"otro\"}")
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/profile-posts/" + postId)
                        .header("Authorization", "Bearer " + outsiderToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/profile-posts/" + postId)
                        .header("Authorization", "Bearer " + staff))
                .andExpect(status().isNoContent());

        var history = jsonOf(getAs("/api/moderation/users/" + author + "/history", staff));
        assertThat(history.get(0).path("action").asText()).isEqualTo("MUTE");

        var wall = jsonOf(getAs("/api/members/" + owner + "/wall", null));
        assertThat(wall.path("totalElements").asLong()).isZero();
    }

    @Test
    void authorCanDeleteOwnPostAndValidationHolds() throws Exception {
        String owner = registerNamed("wallowner3");
        String author = registerNamed("wallauthor3");
        String authorToken = login(author, "Serenidad123");

        postAs("/api/members/" + owner + "/wall", authorToken, "{\"body\":\"   \"}")
                .andExpect(status().isBadRequest());
        postAs("/api/members/" + owner + "/wall", authorToken,
                "{\"body\":\"" + "x".repeat(1001) + "\"}").andExpect(status().isBadRequest());

        var own = jsonOf(postAs("/api/members/" + author + "/wall", authorToken,
                "{\"body\":\"Recordatorio para mí: respirar. 🌬️\"}"));
        assertThat(own.path("author").path("username").asText()).isEqualTo(author);

        mockMvc.perform(delete("/api/profile-posts/" + own.path("id").asLong())
                        .header("Authorization", "Bearer " + authorToken))
                .andExpect(status().isNoContent());

        var wall = jsonOf(getAs("/api/members/" + author + "/wall", null));
        assertThat(wall.path("totalElements").asLong()).isZero();
    }


    @Test
    void wallActionsTravelWithPublicKeys() throws Exception {
        String owner = registerNamed("wallclave");
        String author = registerNamed("muroautor");
        String authorToken = login(author, "Serenidad123");

        var created = jsonOf(postAs("/api/members/" + owner + "/wall", authorToken,
                "{\"body\":\"Mensaje de muro para las claves públicas.\"}"));
        String postKey = created.path("publicKey").asText();
        assertThat(postKey).isNotBlank();

        var liked = jsonOf(postAs("/api/profile-posts/" + postKey + "/like", authorToken, null));
        assertThat(liked.path("likeCount").asLong()).isEqualTo(1);

        var commented = jsonOf(postAs("/api/profile-posts/" + postKey + "/comments", authorToken,
                "{\"body\":\"Comentando por clave.\"}"));
        String commentKey = commented.path("comments").get(0).path("publicKey").asText();
        assertThat(commentKey).isNotBlank();

        var likedComment = jsonOf(postAs("/api/profile-posts/comments/" + commentKey + "/like",
                authorToken, null));
        assertThat(likedComment.path("likeCount").asLong()).isEqualTo(1);

        var edited = jsonOf(putAs("/api/profile-posts/" + postKey, authorToken,
                "{\"body\":\"Mensaje de muro editado por clave pública.\"}"));
        assertThat(edited.path("body").asText()).contains("editado por clave pública");

        postAs("/api/profile-posts/no-es-una-clave/like", authorToken, null)
                .andExpect(status().isNotFound());
    }

    @Test
    void theWallOwnerRemovesWhatOthersWroteWithoutAModerationEntry() throws Exception {
        String owner = registerNamed("wallowner3");
        String ownerToken = login(owner, "Serenidad123");
        String author = registerNamed("wallauthor3");
        String authorToken = login(author, "Serenidad123");

        long postId = jsonOf(postAs("/api/members/" + owner + "/wall", authorToken,
                "{\"body\":\"Algo que no quieres en tu perfil.\"}")).path("id").asLong();

        // The owner never rewrites other people's words, but does take them down (S-95).
        putAs("/api/profile-posts/" + postId, ownerToken, "{\"body\":\"reescrito\"}")
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/profile-posts/" + postId)
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isNoContent());
        assertThat(jsonOf(getAs("/api/members/" + owner + "/wall", null)).path("totalElements").asLong()).isZero();

        // A member tidying their own wall is not a moderator: nothing in the author's history.
        var history = jsonOf(getAs("/api/moderation/users/" + author + "/history", login("admin", DEMO_PASSWORD)));
        assertThat(history.isEmpty()).isTrue();
    }

    @Test
    void likesRespectIgnoringAndIsolationAndRingForTheAuthor() throws Exception {
        String owner = registerNamed("wallowner4");
        String ownerToken = login(owner, "Serenidad123");
        String author = registerNamed("wallauthor4");
        String authorToken = login(author, "Serenidad123");
        String fan = registerNamed("wallfan4");
        String fanToken = login(fan, "Serenidad123");
        String admin = login("admin", DEMO_PASSWORD);

        long postId = jsonOf(postAs("/api/members/" + owner + "/wall", authorToken,
                "{\"body\":\"Un abrazo desde aquí.\"}")).path("id").asLong();

        // The like rings for whoever wrote the words, not for the wall owner (S-96).
        postAs("/api/profile-posts/" + postId + "/like", fanToken, null).andExpect(status().isOk());
        var authorBell = jsonOf(getAs("/api/notifications", authorToken));
        assertThat(authorBell.path("items").get(0).path("type").asText()).isEqualTo("LIKE");
        var ownerBell = jsonOf(getAs("/api/notifications", ownerToken));
        assertThat(ownerBell.path("items").findValuesAsText("type")).doesNotContain("LIKE");
        postAs("/api/profile-posts/" + postId + "/like", fanToken, null).andExpect(status().isOk());

        // Somebody the wall owner ignores cannot like what sits on that wall.
        putAs("/api/members/" + fan + "/ignore", ownerToken, "{}").andExpect(status().isNoContent());
        postAs("/api/profile-posts/" + postId + "/like", fanToken, null).andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/members/" + fan + "/ignore")
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isNoContent());
        postAs("/api/profile-posts/" + postId + "/like", fanToken, null).andExpect(status().isOk());

        // Isolation from the author closes the same door, with the same sentence.
        postAs("/api/moderation/users/" + fan + "/isolate", admin,
                "{\"target\":\"" + author + "\",\"reason\":\"Tensión recurrente\"}")
                .andExpect(status().isOk());
        // Taking the like back is still allowed: it only removes a trace of the fan.
        postAs("/api/profile-posts/" + postId + "/like", fanToken, null).andExpect(status().isOk());
        postAs("/api/profile-posts/" + postId + "/like", fanToken, null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("No puedes reaccionar a esta publicación."));
    }
}
