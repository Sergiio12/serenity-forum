package com.serenity.forum.search;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The forum's own search index (ADR 0025) through the public API: what it
 * folds, what it requires, and that it follows every write that changes a
 * document, with no call site asked to remember it.
 */
class SearchIndexFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private SearchMetrics metrics;

    @Test
    void foldsAccentsCaseAndSpanishPlurals() throws Exception {
        String token = login(registerNamed("foldsearch"), PASSWORD);
        long threadId = createThread(token, "habitos", "Técnicas de respiración para la Ansiedad nocturna",
                "Me ayudan las emociones escritas en un diario íntimo cada noche con jengibre.");

        // Accents and case fold on both sides: the stored «respiración» and the typed «RESPIRACION».
        assertThat(threadIds(search("RESPIRACION"))).contains(threadId);
        // Plurals share a term: the title says «Técnicas», the query «tecnica»; the body «emociones», the
        // query «emocion».
        assertThat(threadIds(search("tecnica"))).contains(threadId);
        assertThat(postThreadIds(search("emocion"))).contains(threadId);
        assertThat(postThreadIds(search("diarios"))).contains(threadId);
        // Stopwords never match on their own: «para la» finds nothing rather than everything.
        JsonNode stopwords = search("para la");
        assertThat(stopwords.path("threads").path("totalElements").asLong()).isZero();
        assertThat(stopwords.path("posts").path("totalElements").asLong()).isZero();
        // Fewer than two characters is still a client error, as before the index.
        getAs("/api/search?q=j", null).andExpect(status().isBadRequest());
    }

    @Test
    void requiresEveryTermAndTakesTheLastOneAsAPrefix() throws Exception {
        String token = login(registerNamed("andsearch"), PASSWORD);
        String marker = "vainilla" + System.nanoTime() % 100000;
        // «habitos» is named «Hábitos y sueño», so the forum name is one of the sources too; pick words it lacks.
        long sleep = createThread(token, "habitos", "Rutina " + marker + " de siesta reparadora",
                "Cuerpo sin las palabras clave del título.");
        long exercise = createThread(token, "habitos", "Rutina " + marker + " de ejercicio suave",
                "Cuerpo sin las palabras clave del título.");

        assertThat(threadIds(search(marker))).containsExactlyInAnyOrder(sleep, exercise);
        // Every term must be there: «siesta» leaves the exercise thread out.
        assertThat(threadIds(search(marker + " siesta"))).containsExactly(sleep);
        // The last term matches as a prefix, so a search typed halfway already answers.
        assertThat(threadIds(search(marker + " ejerc"))).containsExactly(exercise);
        // A term absent from both finds nothing instead of falling back to any match.
        assertThat(threadIds(search(marker + " lavanda"))).isEmpty();

        // Relevance: the thread that also wears the term as a tag outranks the title-only one.
        putAs("/api/threads/" + exercise + "/tags", token, "{\"tags\":[\"" + marker + "\"]}")
                .andExpect(status().isOk());
        assertThat(threadIds(search(marker))).containsExactly(exercise, sleep);
        assertThat(threadIds(search(marker + "&order=oldest"))).containsExactly(sleep, exercise);
        // Quick results read the same index.
        JsonNode quick = jsonOf(getAs("/api/search/quick?q=" + marker, null).andExpect(status().isOk()));
        assertThat(quick.path("threads").get(0).path("id").asLong()).isEqualTo(exercise);
    }

    @Test
    void followsEditsRenamesMovesAndDeletions() throws Exception {
        String token = login(registerNamed("editsearch"), PASSWORD);
        String staff = login("EquipoSerenidad", "Serenidad2026");
        long threadId = createThread(token, "habitos", "Hilo editable con alcaparra",
                "Cuerpo original con la palabra limonero dentro.");
        long postId = firstPostId(threadId);
        long replyId = jsonOf(postAs("/api/threads/" + threadId + "/posts", token,
                "{\"content\":\"Respuesta que menciona el membrillo maduro.\"}").andExpect(status().isCreated()))
                .path("id").asLong();

        // Editing a message swaps its terms; the old word no longer finds it.
        putAs("/api/posts/" + postId, token, "{\"content\":\"Cuerpo nuevo con la palabra kiwi dentro.\"}")
                .andExpect(status().isOk());
        assertThat(postThreadIds(search("limonero"))).doesNotContain(threadId);
        assertThat(postThreadIds(search("kiwi"))).contains(threadId);

        // A staff rename re-indexes the title; a move re-indexes the forum name.
        postAs("/api/threads/" + threadId + "/rename", staff, "{\"title\":\"Hilo renombrado con bergamota\"}")
                .andExpect(status().isOk());
        assertThat(threadIds(search("bergamota"))).contains(threadId);
        assertThat(threadIds(search("alcaparra"))).doesNotContain(threadId);
        postAs("/api/threads/" + threadId + "/move", staff, "{\"categorySlug\":\"ansiedad\"}")
                .andExpect(status().isOk());
        assertThat(threadIds(search("bergamota&category=ansiedad"))).contains(threadId);
        assertThat(threadIds(search("bergamota&category=habitos"))).doesNotContain(threadId);

        // Deleted content is filtered at query time: the rows may stay, the results do not.
        deleteAs("/api/posts/" + replyId, token).andExpect(status().isNoContent());
        assertThat(postThreadIds(search("membrillo"))).doesNotContain(threadId);
        deleteAs("/api/threads/" + threadId, staff).andExpect(status().isOk());
        assertThat(threadIds(search("bergamota"))).doesNotContain(threadId);
        assertThat(postThreadIds(search("kiwi"))).doesNotContain(threadId);
    }

    @Test
    void followsTagForumAndAliasChanges() throws Exception {
        String token = login(registerNamed("tagsearch"), PASSWORD);
        String staff = login("EquipoSerenidad", "Serenidad2026");
        String admin = login("admin", "Serenidad2026");
        String tag = "cardamomo" + System.nanoTime() % 100000;
        long threadId = jsonOf(postAs("/api/categories/habitos/threads", token,
                "{\"title\":\"Hilo etiquetado sin palabras clave\",\"content\":\"Cuerpo neutro del hilo etiquetado.\","
                        + "\"tags\":[\"" + tag + "\"]}").andExpect(status().isCreated())).path("id").asLong();
        assertThat(threadIds(search(tag))).containsExactly(threadId);

        // Renaming the tag changes the document of every thread wearing it.
        putAs("/api/tags/" + tag, staff, "{\"title\":\"Cilantro fresco\"}").andExpect(status().isOk());
        assertThat(threadIds(search("cilantro"))).contains(threadId);

        // An alias of the tag finds its threads while it exists, not after it is dropped.
        String alias = "alcaravea" + System.nanoTime() % 100000;
        postAs("/api/admin/tags/" + tag + "/aliases", staff, "{\"alias\":\"" + alias + "\"}")
                .andExpect(status().isCreated());
        assertThat(threadIds(search(alias))).containsExactly(threadId);
        deleteAs("/api/admin/tags/" + tag + "/aliases/" + alias, staff).andExpect(status().isOk());
        assertThat(threadIds(search(alias))).isEmpty();

        // Renaming a forum re-indexes its threads in one SQL pass, then the name goes back.
        String previousName = jsonOf(getAs("/api/categories/habitos", null)).path("name").asText();
        putAs("/api/categories/habitos", admin, "{\"name\":\"Rutinas con pistacho\"}").andExpect(status().isOk());
        assertThat(threadIds(search("pistacho"))).contains(threadId);
        putAs("/api/categories/habitos", admin, "{\"name\":\"" + previousName + "\"}").andExpect(status().isOk());
        assertThat(threadIds(search("pistacho"))).isEmpty();
    }

    @Test
    void rebuildsOnDemandForAdministratorsOnly() throws Exception {
        String member = login(registerNamed("reindexer"), PASSWORD);
        String admin = login("admin", "Serenidad2026");
        long threadId = createThread(member, "habitos", "Hilo con azafran para reconstruir",
                "Cuerpo con la palabra cúrcuma para reconstruir.");
        // Simulate a stale index: wipe the rows of this thread behind the listener's back.
        jdbc.update("DELETE FROM search_thread_terms WHERE thread_id = ?", threadId);
        jdbc.update("DELETE FROM search_post_terms WHERE post_id = ?", firstPostId(threadId));
        assertThat(threadIds(search("azafran"))).isEmpty();

        long queriesBefore = metrics.queries();
        long rebuildsBefore = metrics.rebuilds();
        postAs("/api/admin/search/reindex", member, "").andExpect(status().isForbidden());
        JsonNode report = jsonOf(postAs("/api/admin/search/reindex", admin, "").andExpect(status().isOk()));
        assertThat(report.path("threads").asLong()).isPositive();
        assertThat(report.path("posts").asLong()).isPositive();
        assertThat(report.path("analyzerVersion").asInt()).isEqualTo(SearchAnalyzer.VERSION);
        assertThat(threadIds(search("azafran"))).contains(threadId);
        assertThat(postThreadIds(search("curcuma"))).contains(threadId);
        assertThat(jdbc.queryForObject("SELECT analyzer_version FROM search_index_state WHERE id = 1",
                Integer.class)).isEqualTo(SearchAnalyzer.VERSION);
        assertThat(auditTrail.findAll()).extracting("action").contains("search_reindexed");
        // The metrics saw the two searches above (two index lookups each) and the rebuild.
        assertThat(metrics.queries()).isGreaterThanOrEqualTo(queriesBefore + 4);
        assertThat(metrics.queryNanos()).isPositive();
        assertThat(metrics.slowestQueryNanos()).isPositive();
        assertThat(metrics.rebuilds()).isEqualTo(rebuildsBefore + 1);
        assertThat(metrics.lastRebuild().threads()).isEqualTo(report.path("threads").asLong());
    }

    /** {@code q} goes as a proper parameter (spaces included); anything after «&» are extra filters. */
    private JsonNode search(String queryString) throws Exception {
        String[] parts = queryString.split("&", 2);
        MockHttpServletRequestBuilder request = get("/api/search" + (parts.length > 1 ? "?" + parts[1] : ""))
                .param("q", parts[0]);
        return jsonOf(mockMvc.perform(request).andExpect(status().isOk()));
    }

    private static List<Long> threadIds(JsonNode results) {
        List<Long> ids = new ArrayList<>();
        results.path("threads").path("items").forEach(item -> ids.add(item.path("id").asLong()));
        return ids;
    }

    private static List<Long> postThreadIds(JsonNode results) {
        List<Long> ids = new ArrayList<>();
        results.path("posts").path("items").forEach(item -> ids.add(item.path("threadId").asLong()));
        return ids;
    }

    private long firstPostId(long threadId) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, null).andExpect(status().isOk()))
                .path("posts").path("items").get(0).path("id").asLong();
    }
}
