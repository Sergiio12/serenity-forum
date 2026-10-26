package com.serenity.forum.moderation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the moderation command center: timed bans with
 * appeals routed to the issuer, profile isolation, post pinning, spam
 * flagging and granular permissions.
 */
class Moderation2FlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void timedBansExpireSupportAppealsRoutedToTheIssuer() throws Exception {
        String member = registerNamed("appealed");
        String memberToken = login(member, "Serenidad123");
        String admin = demoToken("admin");

        long threadId = createThread(demoToken("nube_tinta"), "desahogo", "Hilo de apelaciones",
                "Conversación normal para comprobar la apelación");
        String banBody = "{\"reason\":\"Spam repetido en varios hilos\",\"durationSeconds\":300}";

        postAs("/api/moderation/users/" + member + "/ban", admin, banBody)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.remainingSeconds").value(org.hamcrest.Matchers.greaterThan(0)))
                .andExpect(jsonPath("$.issuedByUsername").value("admin"));

        postAs("/api/threads/" + threadId + "/posts", memberToken, "{\"content\":\"intento mientras sancionado\"}")
                .andExpect(status().isForbidden());

        // The sanctioned member sees the team's decision, never the name behind it (S-91).
        getAs("/api/me/sanction", memberToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.banned").value(true))
                .andExpect(jsonPath("$.issuedByUsername").value(org.hamcrest.Matchers.nullValue()))
                .andExpect(jsonPath("$.remainingSeconds").value(org.hamcrest.Matchers.greaterThan(0)));

        var filed = jsonOf(postAs("/api/appeals", memberToken,
                "{\"message\":\"Creo que fue un error, revisad mis mensajes por favor.\"}"));
        long appealId = filed.path("id").asLong();
        assertThat(filed.path("assignedToUsername").isNull()).as("the author never learns who handles it").isTrue();
        postAs("/api/appeals", memberToken, "{\"message\":\"Segunda apelación para el mismo baneo.\"}")
                .andExpect(status().isBadRequest());

        String staff = demoToken("EquipoSerenidad");
        postAs("/api/moderation/appeals/" + appealId + "/resolve", staff,
                "{\"accept\":false,\"note\":\"no procede\"}").andExpect(status().isForbidden());
        postAs("/api/moderation/appeals/" + appealId + "/assign", staff, "{\"assignee\":\"EquipoSerenidad\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.assignedToUsername").value("EquipoSerenidad"));

        getAs("/api/moderation/appeals?status=PENDING", staff).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id == " + appealId + ")].assignedToUsername")
                        .value(org.hamcrest.Matchers.contains("EquipoSerenidad")));
        getAs("/api/me/sanction", memberToken)
                .andExpect(jsonPath("$.appeal.status").value("PENDING"))
                .andExpect(jsonPath("$.appeal.assignedToUsername").value(org.hamcrest.Matchers.nullValue()));

        postAs("/api/moderation/appeals/" + appealId + "/resolve", staff,
                "{\"accept\":true,\"note\":\"Revisado: procede levantarla\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACCEPTED"));

        getAs("/api/me/sanction", memberToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.banned").value(false));
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"gracias por revisar la apelacion\"}").andExpect(status().isCreated());
    }

    @Test
    void isolationBlocksInteractionsWithTheTargetProfile() throws Exception {
        String author = registerNamed("target");
        String actor = registerNamed("isolated");
        String authorToken = login(author, "Serenidad123");
        String actorToken = login(actor, "Serenidad123");
        String admin = demoToken("admin");

        long threadId = createThread(authorToken, "desahogo", "Hilo del perfil aislado",
                "Mensaje del autor contra el que se prueba el aislamiento");
        long postId = firstPostId(threadId);
        long otherThreadId = createThread(demoToken("nube_tinta"), "desahogo", "Hilo ajeno al aislamiento",
                "Mensaje de otra persona para verificar que el resto funciona");
        long otherPostId = firstPostId(otherThreadId);

        postAs("/api/moderation/users/" + actor + "/isolate", admin,
                "{\"target\":\"" + author + "\",\"reason\":\"Tensión recurrente entre ambos\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.targetUsername").value(author));

        postAs("/api/posts/" + postId + "/react", actorToken, "{\"type\":\"LIKE\"}")
                .andExpect(status().isForbidden());
        postAs("/api/posts/" + otherPostId + "/react", actorToken, "{\"type\":\"LIKE\"}")
                .andExpect(status().isOk());
        postAs("/api/members/" + author + "/wall", actorToken, "{\"body\":\"pasate por mi hilo\"}")
                .andExpect(status().isForbidden());
        postAs("/api/conversations", actorToken,
                "{\"title\":\"hablemos\",\"recipients\":[\"" + author + "\"],\"message\":\"hola\"}")
                .andExpect(status().isForbidden());

        getAs("/api/moderation/users/" + actor + "/isolation", admin)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].targetUsername").value(author));

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .delete("/api/moderation/users/" + actor + "/isolate/" + author)
                        .header("Authorization", "Bearer " + admin))
                .andExpect(status().isNoContent());
        postAs("/api/posts/" + postId + "/react", actorToken, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
    }

    @Test
    void pinnedPostsLeadTheThreadAndSpamHitsTheQueue() throws Exception {
        String author = registerNamed("pinauthor");
        String authorToken = login(author, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        long threadId = createThread(authorToken, "desahogo", "Hilo con anclaje",
                "Primer mensaje del hilo para probar el anclaje de mensajes");
        long firstPost = firstPostId(threadId);
        MvcResult reply = postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"respuesta que sera fijada\"}").andExpect(status().isCreated()).andReturn();
        long replyId = objectMapper.readTree(reply.getResponse().getContentAsString()).path("id").asLong();

        postAs("/api/posts/" + replyId + "/pin", authorToken, null).andExpect(status().isForbidden());
        postAs("/api/posts/" + replyId + "/pin", staff, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pinned").value(true));

        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(detail.path("posts").path("items").get(0).path("id").asLong()).isEqualTo(replyId);
        assertThat(detail.path("posts").path("items").get(0).path("pinned").asBoolean()).isTrue();

        postAs("/api/posts/" + firstPost + "/spam", authorToken, null).andExpect(status().isForbidden());
        postAs("/api/posts/" + firstPost + "/spam", staff, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.category").value("SPAM"));
        getAs("/api/reports", staff)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].category").value("SPAM"));
    }

    @Test
    void granularPermissionsGateTheConsole() throws Exception {
        String admin = demoToken("admin");
        String staff = demoToken("EquipoSerenidad");

        getAs("/api/reports", staff).andExpect(status().isOk());
        getAs("/api/admin/permissions", staff).andExpect(status().isForbidden());

        putAs("/api/admin/users/EquipoSerenidad/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":false}]}")
                .andExpect(status().isOk());
        getAs("/api/reports", staff).andExpect(status().isForbidden());

        putAs("/api/admin/users/EquipoSerenidad/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":true}]}")
                .andExpect(status().isOk());
        getAs("/api/reports", staff).andExpect(status().isOk());

        String outsider = registerNamed("noperm");
        getAs("/api/admin/users/EquipoSerenidad/permissions", login(outsider, "Serenidad123"))
                .andExpect(status().isForbidden());
    }

    @Test
    void banDurationIsValidateAndPermanentBansHaveNoExpiry() throws Exception {
        String member = registerNamed("duration");
        String admin = demoToken("admin");

        postAs("/api/moderation/users/" + member + "/ban", admin,
                "{\"reason\":\"cero segundos\",\"durationSeconds\":0}").andExpect(status().isBadRequest());
        postAs("/api/moderation/users/" + member + "/ban", admin,
                "{\"reason\":\"demasiado largo\",\"durationSeconds\":31536001}").andExpect(status().isBadRequest());
        postAs("/api/moderation/users/" + member + "/ban", admin,
                "{\"reason\":\"permanente sin fecha\",\"durationSeconds\":null}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.remainingSeconds").value(-1))
                .andExpect(jsonPath("$.expiresAt").doesNotExist());
        postAs("/api/moderation/users/" + member + "/ban", admin,
                "{\"reason\":\"duplicado\"}").andExpect(status().isConflict());
    }

    private String demoToken(String username) throws Exception {
        MvcResult result = demoLogin(username, DEMO_PASSWORD).andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }

    private org.springframework.test.web.servlet.ResultActions demoLogin(String username, String password)
            throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + username + "\",\"password\":\"" + password + "\"}"));
    }

    private long firstPostId(long threadId) throws Exception {
        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        return detail.path("posts").path("items").get(0).path("id").asLong();
    }
}
