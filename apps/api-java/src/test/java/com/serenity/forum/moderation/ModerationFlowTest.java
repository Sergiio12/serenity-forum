package com.serenity.forum.moderation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the moderation toolkit: sanctions, report queue, thread
 * management, role administration and the audit trail.
 */
class ModerationFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void bansBlockLoginAndWritingUntilLifted() throws Exception {
        String member = registerNamed("banned");
        String memberToken = login(member, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        long threadId = createThread(demoToken("nube_tinta"), "desahogo", "Hilo antes de la sancion",
                "Conversación normal antes de la sancion del miembro de prueba");
        createThread(memberToken, "desahogo", "Hilo del miembro sancionado",
                "Contenido previo a la sancion");

        postAs("/api/moderation/users/" + member + "/ban", staff,
                "{\"reason\":\"Rompe las normas repetidamente\"}").andExpect(status().isOk());

        // El sancionado conserva la entrada para ver su pantalla de sanción, pero no escribe.
        demoLogin(member, "Serenidad123").andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/posts", memberToken, "{\"content\":\"respuesta tras baneo\"}")
                .andExpect(status().isForbidden());
        postAs("/api/conversations", memberToken,
                "{\"title\":\"Asunto privado\",\"recipients\":[\"nube_tinta\"],\"message\":\"mensaje tras baneo\"}")
                .andExpect(status().isForbidden());
        postAs("/api/members/" + member + "/wall", memberToken, "{\"body\":\"publicacion en el muro tras baneo\"}")
                .andExpect(status().isForbidden());
        getAs("/api/me/sanction", memberToken)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.banned").value(true));

        postAs("/api/moderation/users/" + member + "/unban", staff, null).andExpect(status().isOk());
        demoLogin(member, "Serenidad123").andExpect(status().isOk());
    }

    @Test
    void mutesStopWritingButNotReading() throws Exception {
        String member = registerNamed("muted");
        String memberToken = login(member, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        long threadId = createThread(demoToken("nube_tinta"), "off-topic", "Hilo para probar silencios",
                "Conversación normal antes del silencio");

        postAs("/api/moderation/users/" + member + "/mute", staff,
                "{\"hours\":24,\"reason\":\"Lenguaje inapropiado\"}").andExpect(status().isNoContent());
        getAs("/api/threads/" + threadId, memberToken).andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/posts", memberToken, "{\"content\":\"no deberia salir\"}")
                .andExpect(status().isForbidden());

        postAs("/api/moderation/users/" + member + "/unmute", staff, null).andExpect(status().isNoContent());
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"ya puedo volver a participar\"}").andExpect(status().isCreated());
    }

    @Test
    void enforcesTheStaffHierarchy() throws Exception {
        String plain = registerNamed("plain");
        String plainToken = login(plain, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        postAs("/api/moderation/users/" + plain + "/ban", plainToken, "{\"reason\":\"autoinfligido\"}")
                .andExpect(status().isForbidden());
        postAs("/api/moderation/users/EquipoSerenidad/ban", staff, "{\"reason\":\"autoinfligido del equipo\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/moderation/users/admin/ban", staff, "{\"reason\":\"intento de banear a un admin\"}")
                .andExpect(status().isForbidden());
        putAs("/api/moderation/users/admin/role", staff, "{\"role\":\"MEMBER\"}")
                .andExpect(status().isForbidden());
    }

    @Test
    void runsTheReportQueue() throws Exception {
        String reporter = registerNamed("reporter");
        String reporterToken = login(reporter, "Serenidad123");
        String author = registerNamed("reported");
        String authorToken = login(author, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        long threadId = createThread(authorToken, "bienestar", "Hilo que sera denunciado",
                "Contenido cuestionable del hilo denunciado");
        long postId = firstPostId(threadId);

        postAs("/api/reports", reporterToken,
                "{\"postId\":" + postId + ",\"reason\":\"Contenido inapropiado para el foro\"}")
                .andExpect(status().isCreated());
        postAs("/api/reports", reporterToken,
                "{\"postId\":" + postId + ",\"reason\":\"duplicada mientras sigue abierta\"}")
                .andExpect(status().isConflict());

        getAs("/api/reports?status=OPEN", reporterToken).andExpect(status().isForbidden());
        var queue = jsonOf(getAs("/api/reports?status=OPEN", staff));
        assertThat(queue.path("totalElements").asLong()).isGreaterThanOrEqualTo(1);
        long reportId = queue.path("items").get(0).path("id").asLong();

        postAs("/api/reports/" + reportId + "/resolve", staff,
                "{\"note\":\"Mensaje revisado y autor avisado\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"));
        postAs("/api/reports/" + reportId + "/resolve", staff, "{\"note\":\"reabrir no permitido\"}")
                .andExpect(status().isBadRequest());

        var log = jsonOf(getAs("/api/moderation/log", staff));
        assertThat(log.path("items").get(0).path("action").asText()).isEqualTo("RESOLVE_REPORT");
    }

    @Test
    void managesThreadsRenameMoveSoftDeleteAndRestore() throws Exception {
        String author = registerNamed("threadowner");
        String authorToken = login(author, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        long threadId = createThread(authorToken, "off-topic", "Hilo para operaciones de staff",
                "Contenido original del hilo de operaciones");

        postAs("/api/threads/" + threadId + "/rename", staff, "{\"title\":\"Hilo retitulado por staff\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Hilo retitulado por staff"));

        postAs("/api/threads/" + threadId + "/move", staff, "{\"categorySlug\":\"creatividad\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categorySlug").value("creatividad"));

        deleteAs("/api/threads/" + threadId, staff, "{\"reason\":\"Fuera de lugar\"}")
                .andExpect(status().isOk());

        getAs("/api/threads/" + threadId, authorToken).andExpect(status().isNotFound());
        var listing = jsonOf(getAs("/api/categories/creatividad/threads", null));
        assertThat(listing.path("items").toString()).doesNotContain("Hilo retitulado por staff");

        postAs("/api/threads/" + threadId + "/restore", staff, null).andExpect(status().isOk());
        getAs("/api/threads/" + threadId, authorToken).andExpect(status().isOk());
    }

    @Test
    void adminsChangeRolesAndShapeTheBoardTree() throws Exception {
        String member = registerNamed("futurestaff");
        String memberToken = login(member, "Serenidad123");
        String admin = demoToken("admin");

        postAs("/api/categories/bienestar/forums", memberToken,
                "{\"name\":\"Foro prohibido\"}").andExpect(status().isForbidden());

        putAs("/api/moderation/users/" + member + "/role", admin, "{\"role\":\"STAFF\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("STAFF"));

        var forum = jsonOf(postAs("/api/categories/bienestar/forums", admin,
                "{\"name\":\"Rincón de lectura\",\"description\":\"Lecturas recomendadas\"}"));
        assertThat(forum.path("slug").asText()).isEqualTo("rincon-de-lectura");

        var log = jsonOf(getAs("/api/moderation/log", admin));
        assertThat(log.path("items").toString()).contains("CREATE_FORUM").contains("CHANGE_ROLE");
    }

    @Test
    void listsOnlineMembers() throws Exception {
        // The route serves sixty cards, staff first and then by name; a name
        // that sorts before every letter stays inside the cut however many
        // accounts the rest of the suite has left online.
        String member = registerNamed("0online");
        var online = jsonOf(getAs("/api/members/online", null));
        assertThat(online.toString()).contains(member);
        var summary = jsonOf(getAs("/api/presence/online?limit=1", null));
        assertThat(summary.path("total").asLong()).isGreaterThan(0);
    }

    // ---- helpers -------------------------------------------------------

    private String demoToken(String username) throws Exception {
        MvcResult result = demoLogin(username, DEMO_PASSWORD).andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }

    private ResultActions demoLogin(String username, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + username + "\",\"password\":\"" + password + "\"}"));
    }

    private long firstPostId(long threadId) throws Exception {
        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        return detail.path("posts").path("items").get(0).path("id").asLong();
    }

    private ResultActions deleteAs(String uri, String token, String jsonBody) throws Exception {
        MockHttpServletRequestBuilder request = delete(uri).contentType(MediaType.APPLICATION_JSON);
        if (jsonBody != null) {
            request.content(jsonBody);
        }
        return mockMvc.perform(request.header("Authorization", "Bearer " + token));
    }
}
