package com.serenity.forum.thread;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The thread map: participants, size and most reacted messages.
 */
class ThreadSummaryFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Test
    void theMapCountsParticipantsRepliesAndReactions() throws Exception {
        String opener = registerNamed("mapopener");
        String openerToken = login(opener, PASSWORD);
        String talker = registerNamed("maptalker");
        String talkerToken = login(talker, PASSWORD);
        String reader = registerNamed("mapreader");
        String readerToken = login(reader, PASSWORD);

        long threadId = createThread(openerToken, "habitos", "Mapa del hilo en construcción",
                "Mensaje de apertura del hilo cuyo mapa vamos a comprobar.");
        // Nothing to map yet: one message, one participant, no reactions.
        getAs("/api/threads/" + threadId + "/summary", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.replies").value(0))
                .andExpect(jsonPath("$.participants").value(1))
                .andExpect(jsonPath("$.reactions").value(0))
                .andExpect(jsonPath("$.topPosters[0].member.username").value(opener))
                .andExpect(jsonPath("$.topPosters[0].posts").value(1))
                .andExpect(jsonPath("$.popularPosts").isEmpty());

        JsonNode first = jsonOf(postAs("/api/threads/" + threadId + "/posts", talkerToken,
                "{\"content\":\"**Primera** respuesta del que más habla, con `marcas` de formato.\"}")
                .andExpect(status().isCreated()));
        postAs("/api/threads/" + threadId + "/posts", talkerToken,
                "{\"content\":\"Segunda respuesta del mismo miembro hablador.\"}").andExpect(status().isCreated());
        postAs("/api/threads/" + threadId + "/posts", readerToken,
                "{\"content\":\"Una única respuesta de quien casi solo lee.\"}").andExpect(status().isCreated());
        long firstReply = first.path("id").asLong();
        postAs("/api/posts/" + firstReply + "/react", openerToken, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
        postAs("/api/posts/" + firstReply + "/react", readerToken, "{\"type\":\"LOVE\"}").andExpect(status().isOk());

        JsonNode map = jsonOf(getAs("/api/threads/" + threadId + "/summary", null).andExpect(status().isOk()));
        assertThat(map.path("replies").asLong()).isEqualTo(3);
        assertThat(map.path("participants").asLong()).isEqualTo(3);
        assertThat(map.path("reactions").asLong()).isEqualTo(2);
        assertThat(map.path("createdAt").asText()).isNotBlank();
        assertThat(map.path("lastPostAt").asText()).isNotBlank();
        // Busiest first; ties keep the order of arrival.
        assertThat(map.path("topPosters").get(0).path("member").path("username").asText()).isEqualTo(talker);
        assertThat(map.path("topPosters").get(0).path("posts").asLong()).isEqualTo(2);
        assertThat(map.path("topPosters").get(1).path("member").path("username").asText()).isEqualTo(opener);
        assertThat(map.path("topPosters")).hasSize(3);
        // The one reacted message, as plain text.
        assertThat(map.path("popularPosts")).hasSize(1);
        JsonNode popular = map.path("popularPosts").get(0);
        assertThat(popular.path("postId").asLong()).isEqualTo(firstReply);
        assertThat(popular.path("postKey").asText()).isEqualTo(first.path("publicKey").asText());
        assertThat(popular.path("author").asText()).isEqualTo(talker);
        assertThat(popular.path("reactions").asInt()).isEqualTo(2);
        assertThat(popular.path("excerpt").asText())
                .isEqualTo("Primera respuesta del que más habla, con marcas de formato.");

        // Public by key too, and 404 for a thread that does not exist.
        getAs("/api/threads/" + jsonOf(getAs("/api/threads/" + threadId, null)).path("publicKey").asText()
                + "/summary", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.replies").value(3));
        getAs("/api/threads/999999/summary", null).andExpect(status().isNotFound());
    }

    @Test
    void excerptsCutAtAWordAndFlattenMarkup() {
        String longText = "palabra ".repeat(40).trim();
        String excerpt = ThreadSummaryService.excerptOf(longText);
        assertThat(excerpt).endsWith("…");
        assertThat(excerpt.length()).isLessThanOrEqualTo(ThreadSummaryService.EXCERPT_LENGTH + 1);
        assertThat(excerpt).doesNotContain("palabr…");
        assertThat(ThreadSummaryService.excerptOf("<p>Hola</p>\n\n> cita  aquí")).isEqualTo("Hola cita aquí");
        assertThat(ThreadSummaryService.excerptOf(null)).isEmpty();
        // A cut right after a full stop does not read «8.…».
        String stops = "x".repeat(ThreadSummaryService.EXCERPT_LENGTH - 13) + " hasta ocho. Y luego sigue la frase.";
        assertThat(ThreadSummaryService.excerptOf(stops)).doesNotContain(".…").endsWith("hasta ocho…");
    }
}
