package com.serenity.forum.tag;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Staff tag vocabulary: aliases resolve in public routes and merges preserve
 * the old slug while moving thread links and watches to the destination.
 */
class TagAliasFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Test
    void aliasesResolveAndMergesKeepLinksAndWatches() throws Exception {
        String suffix = Long.toString(System.nanoTime() % 100000);
        String source = "fuente-" + suffix;
        String target = "destino-" + suffix;
        String alias = "vocabulario-antiguo-" + suffix;

        String authorToken = login(registerNamed("aliasauthor"), PASSWORD);
        long sourceThread = createTagged(authorToken, "Hilo de origen", "Contenido de origen", source);
        createTagged(authorToken, "Hilo de ambos", "Contenido compartido", source, target);
        createTagged(authorToken, "Hilo de destino", "Contenido de destino", target);

        String staffToken = login("EquipoSerenidad", "Serenidad2026");
        postAs("/api/admin/tags/" + target + "/aliases", staffToken,
                "{\"alias\":\"" + alias + "\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.slug").value(target))
                .andExpect(jsonPath("$.aliases[0]").value(alias));

        // Assigning the old vocabulary stores the canonical tag, not a second
        // counter or a second tag page. Searching by the alias therefore finds
        // every thread of the canonical tag: the two that already wore it and
        // the one just filed under the old name.
        postAs("/api/categories/ansiedad/threads", authorToken,
                "{\"title\":\"Hilo con vocabulario antiguo\",\"content\":\"Contenido del alias\","
                        + "\"tags\":[\"" + alias + "\"]}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tags[0].slug").value(target));
        getAs("/api/tags/" + alias, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.slug").value(target));
        getAs("/api/tags/search?q=" + alias, null).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].slug").value(target));
        getAs("/api/search?q=" + alias, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.threads.totalElements").value(3));
        getAs("/api/tags/" + alias + "/threads", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(3));

        String watcherToken = login(registerNamed("aliaswatcher"), PASSWORD);
        postAs("/api/tags/" + source + "/watch", watcherToken, "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(true));
        postAs("/api/tags/" + alias + "/watch", watcherToken, "")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(true));

        // A regular member cannot open the staff catalogue.
        getAs("/api/admin/tags", watcherToken).andExpect(status().isForbidden());

        JsonNode merged = jsonOf(postAs("/api/admin/tags/" + source + "/merge", staffToken,
                "{\"target\":\"" + target + "\"}").andExpect(status().isOk()));
        assertThat(merged.path("slug").asText()).isEqualTo(target);
        assertThat(merged.path("aliases").toString()).contains(source, alias);

        // The source URL remains a working alias and the thread with both tags
        // appears only once after the duplicate link is collapsed.
        getAs("/api/tags/" + source, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.slug").value(target));
        JsonNode threads = jsonOf(getAs("/api/tags/" + source + "/threads", null));
        assertThat(threads.path("totalElements").asInt()).isEqualTo(4);
        assertThat(threads.path("items").findValuesAsText("id")).contains(Long.toString(sourceThread));
        getAs("/api/tags/" + target + "/watch", watcherToken).andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(true));
    }

    /**
     * Files a tagged thread in the demo forum. Named apart from the base
     * helper on purpose: with four string arguments Java picked the base
     * {@code createThread(token, categorySlug, title, content)} overload over
     * this varargs one, so two of the three threads of this flow were being
     * posted to a forum called «Hilo de origen» and silently never existed.
     */
    private long createTagged(String token, String title, String content, String... tags) throws Exception {
        String tagJson = "\"" + String.join("\",\"", tags) + "\"";
        JsonNode created = jsonOf(postAs("/api/categories/ansiedad/threads", token,
                "{\"title\":\"" + title + "\",\"content\":\"" + content + "\","
                        + "\"tags\":[" + tagJson + "]}")
                .andExpect(status().isCreated()));
        return created.path("id").asLong();
    }
}
