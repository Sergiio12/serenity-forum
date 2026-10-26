package com.serenity.forum.audit;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Logical deletion of published content (ADR 0006, phase 2): hiding content stops
 * it from being loaded anywhere, and nothing leaves the database.
 *
 * <p>These tests read the rows with {@link JdbcTemplate} on purpose. The
 * application cannot see a deleted row any more —that is what the visibility
 * filter is for—, so the only way to assert that the content is still there, with
 * its actor and its instant, is to ask the database directly.</p>
 */
class LogicalDeletionFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final String STAFF = "EquipoSerenidad";

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void hidingAThreadTakesItsMessagesAndLeavesEveryRowBehind() throws Exception {
        String author = registerNamed("hideauthor");
        String authorToken = login(author, "Serenidad123");
        String replier = registerNamed("hidereplier");
        String replierToken = login(replier, "Serenidad123");
        String saverToken = login(registerNamed("hidesaver"), "Serenidad123");
        long threadId = createThread(authorToken, "desahogo", "Hilo que el equipo oculta",
                "Mensaje inicial del hilo que el equipo va a ocultar.");
        postAs("/api/threads/" + threadId + "/posts", replierToken,
                "{\"content\":\"Respuesta del hilo que el equipo oculta.\"}").andExpect(status().isCreated());
        postAs("/api/threads/" + threadId + "/bookmark", saverToken, null).andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/watch", replierToken, null).andExpect(status().isOk());

        deleteAs("/api/threads/" + threadId, demoToken(STAFF)).andExpect(status().isOk());

        // Invisible for everybody, including its own author.
        getAs("/api/threads/" + threadId, null).andExpect(status().isNotFound());
        getAs("/api/threads/" + threadId, authorToken).andExpect(status().isNotFound());

        // The private lists that point at it answer instead of failing: a bookmark
        // and a watch outlive their thread, and the association of the bookmark is
        // `optional = false`, so rendering it without filtering the thread would
        // fail to load the row rather than skip it.
        getAs("/api/bookmarks", saverToken).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
        assertThat(getAs("/api/watched", replierToken).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString())
                .doesNotContain("Hilo que el equipo oculta");

        // The counters follow the visibility, and the rows are all still there.
        getAs("/api/members/" + replier, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.member.postCount").value(0));
        assertThat(deletedOf("forum_threads", threadId)).isTrue();
        assertThat(jdbc.queryForObject("select deleted_by from forum_threads where id = ?", Long.class, threadId))
                .as("quién ocultó el hilo").isEqualTo(memberId(STAFF));
        assertThat(jdbc.queryForObject("select count(*) from posts where thread_id = ? and deleted = true",
                Integer.class, threadId)).as("el hilo se oculta con sus mensajes").isEqualTo(2);
        assertThat(jdbc.queryForObject("select count(*) from bookmarks where thread_id = ?", Integer.class, threadId))
                .as("el marcador no se destruye").isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from thread_watches where thread_id = ?", Integer.class,
                threadId)).as("la vigilia tampoco").isEqualTo(1);
    }

    @Test
    void theStaffStillOpensAHiddenThreadToDecideWhetherToRestoreIt() throws Exception {
        String authorToken = login(registerNamed("hiddenopenauth"), "Serenidad123");
        String staffToken = demoToken(STAFF);
        long threadId = createThread(authorToken, "desahogo", "Hilo oculto que el equipo revisa",
                "Mensaje inicial del hilo oculto que el equipo revisa.");
        String publicKey = jsonOf(getAs("/api/threads/" + threadId, null)).get("publicKey").asText();
        long earlierReply = jsonOf(postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"Respuesta borrada antes que el hilo, sola.\"}")).get("id").asLong();
        postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"Respuesta que se oculta con el hilo.\"}").andExpect(status().isCreated());
        deleteAs("/api/posts/" + earlierReply, staffToken).andExpect(status().isNoContent());

        deleteAs("/api/threads/" + threadId, staffToken).andExpect(status().isOk());

        // The page the delete button lives on keeps working for the staff —that is
        // where «restaurar» is— by numeric id and by the public key of the URL, with
        // the messages that left with the thread and without the one deleted earlier.
        getAs("/api/threads/" + threadId, staffToken).andExpect(status().isOk())
                .andExpect(jsonPath("$.deleted").value(true))
                .andExpect(jsonPath("$.posts.totalElements").value(2))
                .andExpect(jsonPath("$.posts.items[1].content").value("Respuesta que se oculta con el hilo."));
        getAs("/api/threads/" + publicKey, staffToken).andExpect(status().isOk())
                .andExpect(jsonPath("$.deleted").value(true));
        // Nobody else, not even the author, and the public key leaks nothing.
        getAs("/api/threads/" + threadId, authorToken).andExpect(status().isNotFound());
        getAs("/api/threads/" + publicKey, null).andExpect(status().isNotFound());
        getAs("/api/threads/" + publicKey + "/similar", staffToken).andExpect(status().isNotFound());

        postAs("/api/threads/" + publicKey + "/restore", staffToken, null).andExpect(status().isOk());
        getAs("/api/threads/" + publicKey, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.deleted").value(false))
                .andExpect(jsonPath("$.posts.totalElements").value(2));
    }

    @Test
    void restoringAThreadBringsBackOnlyTheMessagesThatLeftWithIt() throws Exception {
        String authorToken = login(registerNamed("restauthor"), "Serenidad123");
        String keeper = registerNamed("restkeeper");
        String keeperToken = login(keeper, "Serenidad123");
        String goneToken = login(registerNamed("restgone"), "Serenidad123");
        long threadId = createThread(authorToken, "desahogo", "Hilo que se oculta y vuelve",
                "Mensaje inicial del hilo que el equipo oculta y restaura.");
        postAs("/api/threads/" + threadId + "/posts", keeperToken,
                "{\"content\":\"Respuesta que sobrevive a la ocultación.\"}").andExpect(status().isCreated());
        long goneReply = jsonOf(postAs("/api/threads/" + threadId + "/posts", goneToken,
                "{\"content\":\"Respuesta que su autor borra antes de la ocultación.\"}"))
                .path("id").asLong();
        deleteAs("/api/posts/" + goneReply, goneToken).andExpect(status().isNoContent());

        deleteAs("/api/threads/" + threadId, demoToken(STAFF)).andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/restore", demoToken(STAFF), null).andExpect(status().isOk());

        // The thread and the messages that left with it are back; the one its
        // author deleted on its own stays deleted, because it did not leave with
        // the thread. That is what the shared instant of the hiding is for.
        getAs("/api/threads/" + threadId, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.posts.items.length()").value(2));
        getAs("/api/members/" + keeper, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.member.postCount").value(1));
        assertThat(deletedOf("posts", goneReply)).as("la respuesta que su autor borró no revive").isTrue();
        assertThat(deletedOf("forum_threads", threadId)).isFalse();
    }

    @Test
    void aComplaintAboutAMessageOfAHiddenThreadStaysInTheQueue() throws Exception {
        String authorToken = login(registerNamed("qauthor"), "Serenidad123");
        String replierToken = login(registerNamed("qreplier"), "Serenidad123");
        String reporterToken = login(registerNamed("qreporter"), "Serenidad123");
        String staffToken = demoToken(STAFF);
        long threadId = createThread(authorToken, "desahogo", "Hilo denunciado y luego oculto",
                "Mensaje inicial del hilo cuya respuesta se denuncia.");
        long replyId = jsonOf(postAs("/api/threads/" + threadId + "/posts", replierToken,
                "{\"content\":\"Respuesta que otro miembro denuncia.\"}")).path("id").asLong();
        long reportId = jsonOf(postAs("/api/reports", reporterToken,
                "{\"postId\":" + replyId + ",\"reason\":\"Contenido fuera de lugar\"}")).path("id").asLong();

        deleteAs("/api/threads/" + threadId, staffToken).andExpect(status().isOk());

        // The queue renders the complaint instead of breaking: reading the thread
        // of a hidden message is exactly what the visibility filter forbids, so the
        // report is rendered from its identifier and answers «deleted content».
        JsonNode queue = jsonOf(getAs("/api/reports?status=OPEN&size=200", staffToken));
        JsonNode report = findReport(queue, reportId);
        assertThat(report).as("denuncia %s en la cola", reportId).isNotNull();
        assertThat(report.path("contextType").asText()).isEqualTo("ELIMINADO");
        assertThat(report.path("contextLabel").asText()).isEqualTo("contenido eliminado");
        postAs("/api/reports/" + reportId + "/dismiss", staffToken, "{\"note\":\"El hilo está oculto\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISMISSED"));
    }

    @Test
    void discardingANotificationHidesItAndRecordsWhoDidIt() throws Exception {
        String author = registerNamed("notifauthor");
        String authorToken = login(author, "Serenidad123");
        String replierToken = login(registerNamed("notifreplier"), "Serenidad123");
        long threadId = createThread(authorToken, "ansiedad", "Hilo que notifica a su autor",
                "Mensaje inicial del hilo que va a notificar.");
        postAs("/api/threads/" + threadId + "/posts", replierToken, "{\"content\":\"Respuesta notificada.\"}")
                .andExpect(status().isCreated());
        long notificationId = jsonOf(getAs("/api/notifications", authorToken))
                .path("items").get(0).path("id").asLong();

        deleteAs("/api/notifications/" + notificationId, authorToken).andExpect(status().isNoContent());

        getAs("/api/notifications", authorToken).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0));
        assertThat(deletedOf("notifications", notificationId)).isTrue();
        assertThat(jdbc.queryForObject("select deleted_by from notifications where id = ?", Long.class,
                notificationId)).as("la descarta su destinataria").isEqualTo(memberId(author));
        assertThat(jdbc.queryForObject("select count(*) from notifications where id = ?", Integer.class,
                notificationId)).as("la fila sigue ahí").isEqualTo(1);
    }

    @Test
    void whoeverDeletesContentIsRecordedOnTheRow() throws Exception {
        String authorToken = login(registerNamed("actorauthor"), "Serenidad123");
        String own = registerNamed("actorown");
        String ownToken = login(own, "Serenidad123");
        String staffDeleted = registerNamed("actorstaff");
        long threadId = createThread(authorToken, "desahogo", "Hilo con dos respuestas borradas",
                "Mensaje inicial del hilo con dos respuestas que se borran.");
        long ownReply = jsonOf(postAs("/api/threads/" + threadId + "/posts", ownToken,
                "{\"content\":\"Respuesta que su propio autor borra.\"}")).path("id").asLong();
        long staffReply = jsonOf(postAs("/api/threads/" + threadId + "/posts", login(staffDeleted, "Serenidad123"),
                "{\"content\":\"Respuesta que borra el equipo de moderación.\"}")).path("id").asLong();

        deleteAs("/api/posts/" + ownReply, ownToken).andExpect(status().isNoContent());
        deleteAs("/api/posts/" + staffReply, demoToken(STAFF)).andExpect(status().isNoContent());

        assertThat(deletedOf("posts", ownReply)).isTrue();
        assertThat(deletedOf("posts", staffReply)).isTrue();
        assertThat(jdbc.queryForObject("select deleted_by from posts where id = ?", Long.class, ownReply))
                .as("se borra a sí misma").isEqualTo(memberId(own));
        assertThat(jdbc.queryForObject("select deleted_by from posts where id = ?", Long.class, staffReply))
                .as("borra el equipo").isEqualTo(memberId(STAFF));
        assertThat(jdbc.queryForObject("select deleted_at is not null from posts where id = ?", Boolean.class,
                ownReply)).as("con su fecha").isTrue();
        // The thread survives with its opening message, and the content of the
        // deleted replies is still in the database, unreadable but not gone.
        getAs("/api/threads/" + threadId, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.posts.items.length()").value(1));
        assertThat(jdbc.queryForObject("select count(*) from posts where id = ? and content is not null",
                Integer.class, staffReply)).isEqualTo(1);
    }

    // ---- helpers -------------------------------------------------------

    private Boolean deletedOf(String table, long id) {
        return jdbc.queryForObject("select deleted from " + table + " where id = ?", Boolean.class, id);
    }

    private Long memberId(String username) {
        return jdbc.queryForObject("select id from users where username = ?", Long.class, username);
    }

    private JsonNode findReport(JsonNode queue, long reportId) {
        for (JsonNode item : queue.path("items")) {
            if (item.path("id").asLong() == reportId) {
                return item;
            }
        }
        return null;
    }

    private String demoToken(String username) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"" + username + "\",\"password\":\"" + DEMO_PASSWORD + "\"}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }
}
