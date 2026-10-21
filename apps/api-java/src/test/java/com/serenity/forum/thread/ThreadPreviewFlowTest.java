package com.serenity.forum.thread;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

/**
 * Integration tests for the preview of the opening message in thread
 * listings: plain text, cut at a word, and absent whenever the opening must
 * stay behind a notice.
 */
class ThreadPreviewFlowTest extends BaseIntegrationTest {

    @Test
    void boardListingsPreviewTheOpeningAsPlainText() throws Exception {
        String author = register("previewauthor");
        long thread = createThread(author, "off-topic", "Primera semana sin cafe por las tardes",
                "**Hola** a todos: esta es *mi* primera semana sin `cafe` por las tardes y duermo mejor.");

        JsonNode item = itemOf("/api/categories/off-topic/threads?size=50", thread);
        assertThat(item.path("excerpt").asText())
                .isEqualTo("Hola a todos: esta es mi primera semana sin cafe por las tardes y duermo mejor.");
    }

    @Test
    void longOpeningsAreCutAtAWordWithAnEllipsis() throws Exception {
        String author = register("previewlong");
        String content = "palabra ".repeat(40).strip();
        long thread = createThread(author, "off-topic", "Un hilo con un mensaje largo de verdad", content);

        JsonNode item = itemOf("/api/categories/off-topic/threads?size=50", thread);
        String excerpt = item.path("excerpt").asText();
        assertThat(excerpt).endsWith("…");
        assertThat(excerpt.length()).isLessThanOrEqualTo(ThreadSummaryService.EXCERPT_LENGTH + 1);
        assertThat(excerpt).doesNotContain("palabr…");
    }

    @Test
    void sensitiveOpeningsAreNotPreviewed() throws Exception {
        String author = register("previewsensitive");
        JsonNode created = jsonOf(postAs("/api/categories/off-topic/threads", author, """
                {"title":"Un tema que prefiero avisar antes",
                 "content":"Detalle delicado que no debe asomar en el listado del tablon.",
                 "sensitiveContent":true}
                """));
        long thread = created.path("id").asLong();

        JsonNode item = itemOf("/api/categories/off-topic/threads?size=50", thread);
        assertThat(item.path("excerpt").isNull()).as("a sensitive opening stays behind its notice").isTrue();
        assertThat(item.toString()).doesNotContain("Detalle delicado");
    }

    @Test
    void similarThreadsShowTitlesOnly() throws Exception {
        String author = register("previewsimilar");
        long first = createThread(author, "juegos", "Juego de las palabras encadenadas",
                "Empiezo yo con una palabra cualquiera para encadenar.");
        createThread(author, "juegos", "Juego de contar hasta cien entre todos",
                "Empiezo yo con el uno y seguimos entre todos.");

        JsonNode similar = jsonOf(getAs("/api/threads/" + first + "/similar", null));
        assertThat(similar.size()).isGreaterThan(0);
        for (JsonNode item : similar) {
            assertThat(item.path("excerpt").isNull()).isTrue();
        }
    }

    private JsonNode itemOf(String path, long threadId) throws Exception {
        for (JsonNode item : jsonOf(getAs(path, null)).path("items")) {
            if (item.path("id").asLong() == threadId) {
                return item;
            }
        }
        throw new AssertionError("thread " + threadId + " not listed at " + path);
    }
}
