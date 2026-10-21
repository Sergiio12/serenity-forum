package com.serenity.forum.tag;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for thread prefixes and tags: assignment, tag pages,
 * the cloud, autocomplete, the board prefix filter and the staff rename.
 */
class TagFlowTest extends BaseIntegrationTest {

    @Test
    void threadsWearPrefixAndTagsThroughTheirWholeLifecycle() throws Exception {
        String author = registerNamed("tagger");
        String token = login(author, "Serenidad123");

        String body = "{\"title\":\"Hilo con etiquetas de prueba\",\"content\":\"Contenido del hilo etiquetado\","
                + "\"prefix\":\"DUDA\",\"tags\":[\"Ansiedad\",\" respiro \",\"ansiedad\"]}";
        var action = postAs("/api/categories/ansiedad/threads", token, body)
                .andExpect(status().isCreated());

        // Duplicates collapse and titles are kept for display.
        action.andExpect(jsonPath("$.prefix.key").value("DUDA"))
                .andExpect(jsonPath("$.prefix.title").value("Duda"))
                .andExpect(jsonPath("$.tags.length()").value(2));

        long threadId = jsonOf(action).path("id").asLong();
        String strangerToken = login(registerNamed("bystander"), "Serenidad123");

        // Only the author or the staff may retag.
        putAs("/api/threads/" + threadId + "/tags", strangerToken, "{\"tags\":[\"intruso\"]}")
                .andExpect(status().isForbidden());

        putAs("/api/threads/" + threadId + "/tags", token, "{\"tags\":[\"relajación\",\"música\"]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        // The board filter narrows the listing to the prefixed threads.
        getAs("/api/categories/ansiedad/threads?prefix=DUDA", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id == " + threadId + ")]").exists());

        getAs("/api/categories/ansiedad/threads?prefix=EMERGENCIA", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(0));

        // The tag page lists the thread and the cloud exposes the tag.
        getAs("/api/tags/ansiedad/threads", token)
                .andExpect(status().isOk());
        getAs("/api/tags?limit=10", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.slug == 'relajación')]").exists());
        getAs("/api/tags/search?q=rela", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].slug").value("relajación"));

        // Clearing the prefix works; unknown prefixes fail.
        putAs("/api/threads/" + threadId + "/prefix", token, "{\"prefix\":null}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").doesNotExist());
        putAs("/api/threads/" + threadId + "/prefix", token, "{\"prefix\":\"IMPOSIBLE\"}")
                .andExpect(status().isNotFound());

        // Too many tags are rejected.
        putAs("/api/threads/" + threadId + "/tags", token,
                "{\"tags\":[\"a\",\"b\",\"c\",\"d\",\"e\",\"f\"]}")
                .andExpect(status().isBadRequest());

        // The staff renames a tag; members cannot.
        String staffToken = login("EquipoSerenidad", "Serenidad2026");
        putAs("/api/tags/relajación", staffToken, "{\"title\":\"Técnicas de relajación\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Técnicas de relajación"));
        putAs("/api/tags/relajación", strangerToken, "{\"title\":\"Sabotaje\"}")
                .andExpect(status().isForbidden());
    }


    @Test
    void anUnknownTagIs404ForItsCardAndForItsThreads() throws Exception {
        getAs("/api/tags/etiqueta-inexistente", null).andExpect(status().isNotFound());
        getAs("/api/tags/etiqueta-inexistente/threads", null)
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Etiqueta no encontrada: etiqueta-inexistente"));
    }

    @Test
    void staffTagRenameLandsInTheAuditTrail() throws Exception {
        String author = registerNamed("tagaudit");
        String token = login(author, "Serenidad123");
        postAs("/api/categories/ansiedad/threads", token,
                "{\"title\":\"Hilo para auditar etiquetas\",\"content\":\"Contenido base\","
                        + "\"tags\":[\"conrostro\"]}").andExpect(status().isCreated());

        String staffToken = login("EquipoSerenidad", "Serenidad2026");
        putAs("/api/tags/conrostro", staffToken, "{\"title\":\"Renombrada y auditada\"}")
                .andExpect(status().isOk());

        String admin = login("admin", "Serenidad2026");
        JsonNode audit = jsonOf(getAs("/api/admin/audit?page=0&size=30", admin));
        boolean tagRenamed = false;
        for (JsonNode entry : audit.path("items")) {
            if ("tag_renamed".equals(entry.path("action").asText())
                    && "EquipoSerenidad".equals(entry.path("actor").asText())
                    && entry.path("detail").asText().contains("Renombrada y auditada")) {
                tagRenamed = true;
            }
        }
        assertThat(tagRenamed).as("payload: %s", audit).isTrue();
    }
}
