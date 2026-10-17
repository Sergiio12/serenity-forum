package com.serenity.forum.post;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Deletion of a message and of the thread that loses its only message. Whatever
 * pointed at the deleted content follows it (reactions, poll and its votes,
 * bookmarks, the solved mark) and a complaint filed against it stays in the
 * moderation queue, rendered as deleted content.
 */
class PostDeletionFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void deletingAReactedOpeningMessageTakesTheThreadWithIt() throws Exception {
        String author = registerNamed("delreact");
        String authorToken = login(author, "Serenidad123");
        String reader = registerNamed("delreactreader");
        long threadId = createThread(authorToken, "desahogo", "Hilo con una reacción",
                "Mensaje inicial que recibe una reacción antes de ser borrado.");
        long postId = firstPostId(threadId);
        postAs("/api/posts/" + postId + "/react", login(reader, "Serenidad123"), "{\"type\":\"LIKE\"}")
                .andExpect(status().isOk());

        deleteAs("/api/posts/" + postId, authorToken).andExpect(status().isNoContent());

        getAs("/api/threads/" + threadId, null).andExpect(status().isNotFound());
        // the counter of the author follows the removed message instead of drifting
        getAs("/api/members/" + author, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.member.postCount").value(0));
    }

    @Test
    void deletingABookmarkedThreadLeavesTheSaversListClean() throws Exception {
        String author = registerNamed("delbookmark");
        String authorToken = login(author, "Serenidad123");
        String saver = registerNamed("delbookmarksaver");
        String saverToken = login(saver, "Serenidad123");
        long threadId = createThread(authorToken, "habitos", "Hilo guardado por otro miembro",
                "Mensaje inicial del hilo que otro miembro guarda en su lista.");
        postAs("/api/threads/" + threadId + "/bookmark", saverToken, null).andExpect(status().isOk());
        assertThat(jsonOf(getAs("/api/bookmarks", saverToken)).path("totalElements").asLong()).isEqualTo(1);

        deleteAs("/api/posts/" + firstPostId(threadId), authorToken).andExpect(status().isNoContent());

        getAs("/api/threads/" + threadId, null).andExpect(status().isNotFound());
        assertThat(jsonOf(getAs("/api/bookmarks", saverToken)).path("totalElements").asLong()).isZero();
    }

    @Test
    void deletingAThreadWithAVotedPollRemovesThePollAndItsVotes() throws Exception {
        String author = registerNamed("delpoll");
        String authorToken = login(author, "Serenidad123");
        String voter = registerNamed("delpollvoter");
        long threadId = createThreadWithPoll(authorToken);
        JsonNode detail = jsonOf(getAs("/api/threads/" + threadId, null));
        long optionId = detail.path("poll").path("options").get(0).path("id").asLong();
        postAs("/api/threads/" + threadId + "/poll/vote", login(voter, "Serenidad123"),
                "{\"optionId\":" + optionId + "}").andExpect(status().isOk());

        deleteAs("/api/posts/" + detail.path("posts").path("items").get(0).path("id").asLong(), authorToken)
                .andExpect(status().isNoContent());

        getAs("/api/threads/" + threadId, null).andExpect(status().isNotFound());
    }

    @Test
    void deletingTheBestAnswerUnsolvesTheThread() throws Exception {
        String author = registerNamed("delanswer");
        String authorToken = login(author, "Serenidad123");
        String helper = registerNamed("delanswerhelper");
        String helperToken = login(helper, "Serenidad123");
        long threadId = createThread(authorToken, "habitos", "Hilo con la solución marcada",
                "Pregunta inicial del hilo cuya respuesta elegida será borrada.");
        long answerId = jsonOf(postAs("/api/threads/" + threadId + "/posts", helperToken,
                "{\"content\":\"Respuesta que el autor del hilo marca como solución.\"}")).path("id").asLong();
        postAs("/api/threads/" + threadId + "/best-answer/" + answerId, authorToken, null)
                .andExpect(status().isOk());
        assertThat(jsonOf(getAs("/api/threads/" + threadId, null)).path("bestAnswerPostId").asLong())
                .isEqualTo(answerId);

        deleteAs("/api/posts/" + answerId, helperToken).andExpect(status().isNoContent());

        getAs("/api/threads/" + threadId, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.bestAnswerPostId").doesNotExist());
    }

    @Test
    void deletingAReportedReplyKeepsTheComplaintAsDeletedContent() throws Exception {
        String author = registerNamed("delreported");
        String authorToken = login(author, "Serenidad123");
        String replier = registerNamed("delreportedreply");
        String replierToken = login(replier, "Serenidad123");
        String reporter = registerNamed("delreportedby");
        String staff = demoToken("EquipoSerenidad");
        long threadId = createThread(authorToken, "desahogo", "Hilo con una respuesta denunciada",
                "Mensaje inicial del hilo que recibe una respuesta denunciada.");
        long replyId = jsonOf(postAs("/api/threads/" + threadId + "/posts", replierToken,
                "{\"content\":\"Respuesta que otro miembro denuncia y su autor borra después.\"}"))
                .path("id").asLong();
        long reportId = jsonOf(postAs("/api/reports", login(reporter, "Serenidad123"),
                "{\"postId\":" + replyId + ",\"reason\":\"Contenido fuera de lugar\"}")).path("id").asLong();

        deleteAs("/api/posts/" + replyId, replierToken).andExpect(status().isNoContent());

        // the thread survives without the reply
        getAs("/api/threads/" + threadId, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.posts.items.length()").value(1));

        // the complaint stays in the queue, without subject, and can still be reviewed
        JsonNode report = findReport(jsonOf(getAs("/api/reports?status=OPEN&size=200", staff)), reportId);
        assertThat(report).as("denuncia %s en la cola", reportId).isNotNull();
        assertThat(report.path("contextType").asText()).isEqualTo("ELIMINADO");
        assertThat(report.path("contextLabel").asText()).isEqualTo("contenido eliminado");
        assertThat(report.path("content").isNull()).isTrue();
        postAs("/api/reports/" + reportId + "/dismiss", staff, "{\"note\":\"El contenido ya no existe\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISMISSED"))
                .andExpect(jsonPath("$.contextType").value("ELIMINADO"));
    }

    @Test
    void deletingAReportedWallPostKeepsTheComplaintAsDeletedContent() throws Exception {
        String owner = registerNamed("delwall");
        String ownerToken = login(owner, "Serenidad123");
        String reporter = registerNamed("delwallreporter");
        String staff = demoToken("EquipoSerenidad");
        long wallPostId = jsonOf(postAs("/api/members/" + owner + "/wall", ownerToken,
                "{\"body\":\"Publicación en mi propio muro que borro después de ser denunciada.\"}"))
                .path("id").asLong();
        long reportId = jsonOf(postAs("/api/reports", login(reporter, "Serenidad123"),
                "{\"profilePostId\":" + wallPostId + ",\"reason\":\"Publicación fuera de lugar\"}"))
                .path("id").asLong();

        deleteAs("/api/profile-posts/" + wallPostId, ownerToken).andExpect(status().isNoContent());

        JsonNode report = findReport(jsonOf(getAs("/api/reports?status=OPEN&size=200", staff)), reportId);
        assertThat(report).as("denuncia %s en la cola", reportId).isNotNull();
        assertThat(report.path("contextType").asText()).isEqualTo("ELIMINADO");
        postAs("/api/reports/" + reportId + "/resolve", staff, "{}").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"))
                .andExpect(jsonPath("$.contextType").value("ELIMINADO"));
    }

    // ---- helpers -------------------------------------------------------

    private long createThreadWithPoll(String token) throws Exception {
        String body = "{\"title\":\"Hilo con encuesta votada\",\"content\":\"Contenido del hilo con encuesta votada.\","
                + "\"poll\":{\"question\":\"¿Qué rutina prefieres?\","
                + "\"options\":[\"Caminar al aire libre\", \"Respiración guiada\"]}}";
        return jsonOf(postAs("/api/categories/off-topic/threads", token, body)
                .andExpect(status().isCreated())).path("id").asLong();
    }

    private long firstPostId(long threadId) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").get(0)
                .path("id").asLong();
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
