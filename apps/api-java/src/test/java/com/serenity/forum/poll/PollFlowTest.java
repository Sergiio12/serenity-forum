package com.serenity.forum.poll;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for thread polls: creation with the thread, voting and
 * vote changes, closure rules and validation.
 */
class PollFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void createsThreadsWithPollAndLetsMembersChangeTheirVote() throws Exception {
        String author = registerNamed("pollauthor");
        String authorToken = login(author, "Serenidad123");

        long threadId = createThreadWithPoll(authorToken, "¿Cuál es tu rutina favorita?",
                "[\"Caminar al aire libre\", \"Respiración guiada\", \"Escribir un diario\"]");

        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(detail.path("poll").path("question").asText()).isEqualTo("¿Cuál es tu rutina favorita?");
        assertThat(detail.path("poll").path("options")).hasSize(3);
        assertThat(detail.path("poll").path("totalVotes").asLong()).isZero();

        String voter = registerNamed("voter");
        String voterToken = login(voter, "Serenidad123");
        long firstOptionId = detail.path("poll").path("options").get(0).path("id").asLong();
        long secondOptionId = detail.path("poll").path("options").get(1).path("id").asLong();

        var afterFirstVote = jsonOf(postAs("/api/threads/" + threadId + "/poll/vote", voterToken,
                "{\"optionId\":" + firstOptionId + "}"));
        assertThat(afterFirstVote.path("myVotedOptionId").asLong()).isEqualTo(firstOptionId);
        assertThat(afterFirstVote.path("totalVotes").asLong()).isEqualTo(1);
        assertThat(afterFirstVote.path("options").get(0).path("votes").asLong()).isEqualTo(1);

        var afterChange = jsonOf(postAs("/api/threads/" + threadId + "/poll/vote", voterToken,
                "{\"optionId\":" + secondOptionId + "}"));
        assertThat(afterChange.path("myVotedOptionId").asLong()).isEqualTo(secondOptionId);
        assertThat(afterChange.path("totalVotes").asLong()).isEqualTo(1);
        assertThat(afterChange.path("options").get(0).path("votes").asLong()).isZero();
        assertThat(afterChange.path("options").get(1).path("votes").asLong()).isEqualTo(1);

        var anonymous = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(anonymous.path("poll").path("myVotedOptionId").isNull()).isTrue();
        assertThat(anonymous.path("poll").path("totalVotes").asLong()).isEqualTo(1);
    }

    @Test
    void rejectsInvalidPollDefinitions() throws Exception {
        String author = registerNamed("pollstrict");
        String authorToken = login(author, "Serenidad123");

        expectBadRequest(authorToken, "Título válido para encuesta corta", "{\"question\":\"¿?\","
                + "\"options\":[\"Solo una\"]}");
        expectBadRequest(authorToken, "Título válido para encuesta repetida",
                "{\"question\":\"Pregunta repetida\",\"options\":[\"Sí\",\"sí\"]}");
        expectBadRequest(authorToken, "Título válido para encuesta vacía",
                "{\"question\":\"Pregunta vacía\",\"options\":[\"Sí\",\"\"]}");
    }

    @Test
    void closureBlocksVotingAndRespectsPermissions() throws Exception {
        String author = registerNamed("pollcloser");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThreadWithPoll(authorToken, "¿Preferís mañana o tarde?",
                "[\"Mañana\", \"Tarde\"]");

        String voter = registerNamed("pollvoter");
        String voterToken = login(voter, "Serenidad123");
        String staff = demoToken("EquipoSerenidad");

        mockMvc.perform(post("/api/threads/" + threadId + "/poll/close")
                        .header("Authorization", "Bearer " + voterToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/threads/" + threadId + "/poll/vote")
                        .header("Authorization", "Bearer " + voterToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":999999}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(post("/api/threads/" + threadId + "/poll/close")
                        .header("Authorization", "Bearer " + staff))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.closed").value(true));

        mockMvc.perform(post("/api/threads/" + threadId + "/poll/vote")
                        .header("Authorization", "Bearer " + voterToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"optionId\":1}"))
                .andExpect(status().isBadRequest());

        var log = jsonOf(getAs("/api/moderation/log", staff));
        assertThat(log.path("items").get(0).path("action").asText()).isEqualTo("CLOSE_POLL");
    }

    @Test
    void thePollOfAThreadInQuarantineDoesNotExistForTheRestOfTheForum() throws Exception {
        String admin = demoToken("admin");
        long filterId = jsonOf(postAs("/api/admin/word-filters", admin,
                "{\"pattern\":\"zarandajaencuestarevision\",\"action\":\"QUARANTINE\"}")).path("id").asLong();
        try {
            String authorToken = login(registerNamed("encuestada"), "Serenidad123");
            var held = jsonOf(postAs("/api/categories/off-topic/threads", authorToken, """
                    {"title":"Duda zarandajaencuestarevision","content":"Contenido del hilo con encuesta",
                     "poll":{"question":"¿Qué te ayuda más?","options":["Hablar","Caminar"]}}
                    """).andExpect(status().isCreated()));
            assertThat(held.path("awaitingReview").asBoolean()).isTrue();
            long threadId = held.path("id").asLong();
            long optionId = held.path("poll").path("options").get(0).path("id").asLong();

            // Another member sees neither the thread nor, through the vote, its poll (S-89).
            String otherToken = login(registerNamed("curiosa"), "Serenidad123");
            getAs("/api/threads/" + threadId, otherToken).andExpect(status().isNotFound());
            postAs("/api/threads/" + threadId + "/poll/vote", otherToken, "{\"optionId\":" + optionId + "}")
                    .andExpect(status().isNotFound());
            postAs("/api/threads/" + threadId + "/poll/close", otherToken, null).andExpect(status().isNotFound());

            // The author follows their own thread and may vote; the staff reviews it in place.
            postAs("/api/threads/" + threadId + "/poll/vote", authorToken, "{\"optionId\":" + optionId + "}")
                    .andExpect(status().isOk());
            assertThat(jsonOf(getAs("/api/threads/" + threadId, admin)).path("poll").path("totalVotes").asLong())
                    .isEqualTo(1);
        } finally {
            deleteAs("/api/admin/word-filters/" + filterId, admin).andExpect(status().isNoContent());
        }
    }

    // ---- helpers -------------------------------------------------------

    private long createThreadWithPoll(String token, String question, String optionsJson) throws Exception {
        String body = "{\"title\":\"Hilo con encuesta de prueba\",\"content\":\"Contenido del hilo con encuesta\","
                + "\"poll\":{\"question\":\"" + question + "\",\"options\":" + optionsJson + "}}";
        var response = jsonOf(postAs("/api/categories/off-topic/threads", token, body)
                .andExpect(status().isCreated()));
        return response.path("id").asLong();
    }

    private void expectBadRequest(String token, String title, String pollJson) throws Exception {
        String body = "{\"title\":\"" + title + "\",\"content\":\"Contenido de validación suficiente\","
                + "\"poll\":" + pollJson + "}";
        mockMvc.perform(post("/api/categories/off-topic/threads")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isBadRequest());
    }

    private String demoToken(String username) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + username + "\",\"password\":\"" + DEMO_PASSWORD + "\"}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }
}
