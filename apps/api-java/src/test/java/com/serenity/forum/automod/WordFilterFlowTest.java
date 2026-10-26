package com.serenity.forum.automod;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;

/**
 * Automoderation by word filters: an administrator describes what must not
 * reach the community and every new message is screened against it before it
 * is published.
 */
class WordFilterFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void aBlockedWordRefusesTheMessageAndCountsTheAttempt() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("bloqueado");
        String memberToken = login(member, "Serenidad123");

        long threadId = createThread(memberToken, "desahogo", "Hilo del filtro de bloqueo",
                "Mensaje inicial sin la palabra filtrada");

        long filterId = createFilter(admin, "zarandajabloqueo", "BLOCK");

        // the message is refused and never reaches the thread
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Llevo una zarandajabloqueo dentro del texto\"}")
                .andExpect(status().isBadRequest());

        JsonNode thread = jsonOf(getAs("/api/threads/" + threadId, memberToken));
        assertThat(thread.toString()).doesNotContain("zarandajabloqueo");

        // a clean message still goes through
        postAs("/api/threads/" + threadId + "/posts", memberToken, "{\"content\":\"Mensaje limpio de prueba\"}")
                .andExpect(status().isCreated());

        // the refused attempt is still counted: blocking must be measurable
        JsonNode filters = jsonOf(getAs("/api/admin/word-filters", admin));
        assertThat(hitsOf(filters, filterId)).isEqualTo(1);
    }

    @Test
    void aQuarantinedWordHoldsTheMessageInTheStaffQueue() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("cuarentena");
        String memberToken = login(member, "Serenidad123");

        long threadId = createThread(memberToken, "desahogo", "Hilo del filtro de cuarentena",
                "Mensaje inicial sin la palabra filtrada");
        createFilter(admin, "zarandajacuarentena", "QUARANTINE");

        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Texto con zarandajacuarentena incluida\"}"));
        long postId = reply.path("id").asLong();

        // published, but held for the staff instead of reaching the community
        assertThat(reply.path("quarantined").asBoolean()).isTrue();

        JsonNode queue = jsonOf(getAs("/api/moderation/quarantine", admin));
        assertThat(findPostId(queue, postId)).isTrue();
    }

    @Test
    void matchingIgnoresCaseAndAccentsButRespectsWordBoundaries() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("limites");
        String memberToken = login(member, "Serenidad123");

        long threadId = createThread(memberToken, "desahogo", "Hilo de los limites del filtro",
                "Mensaje inicial sin la palabra filtrada");
        createFilter(admin, "Café Amargo", "BLOCK");

        // same phrase with different case, accents and spacing is still caught
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Pido un cafe   amargo por favor\"}")
                .andExpect(status().isBadRequest());

        // a single word of the phrase does not trip the rule
        postAs("/api/threads/" + threadId + "/posts", memberToken, "{\"content\":\"Solo quiero un amargo\"}")
                .andExpect(status().isCreated());

        // a whole-word filter does not catch it inside a longer word
        createFilter(admin, "spam", "BLOCK");
        postAs("/api/threads/" + threadId + "/posts", memberToken, "{\"content\":\"Esto es spamming reiterado\"}")
                .andExpect(status().isCreated());
        postAs("/api/threads/" + threadId + "/posts", memberToken, "{\"content\":\"Esto es spam directo\"}")
                .andExpect(status().isBadRequest());
    }

    @Test
    void theProfileTextsAndThePresenceSectionGoThroughTheSameFilter() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("perfilado");
        String memberToken = login(member, "Serenidad123");
        createFilter(admin, "zarandajaperfil", "BLOCK");

        // Signature, biography and location are public text: refused like a message (S-83).
        putAs("/api/members/me", memberToken, "{\"signature\":\"Firma con zarandajaperfil al final\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(containsString("en la biografía, la ubicación o la firma")));
        putAs("/api/members/me", memberToken, "{\"bio\":\"Bio limpia\",\"location\":\"ZARANDAJAPERFIL\"}")
                .andExpect(status().isBadRequest());
        putAs("/api/members/me", memberToken, "{\"bio\":\"Bio limpia\",\"signature\":\"Firma limpia\"}")
                .andExpect(status().isOk());
        JsonNode profile = jsonOf(getAs("/api/members/" + member, memberToken));
        assertThat(profile.toString()).doesNotContain("zarandajaperfil");

        // The «viewing …» section is plain text through the same filter; a clean label still works.
        postAs("/api/presence/ping", memberToken, "{\"section\":\"zarandajaperfil\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/presence/ping", memberToken, "{\"section\":\"<b>un hilo</b>\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/presence/ping", memberToken, "{\"section\":\"un hilo\"}")
                .andExpect(status().isNoContent());
    }

    @Test
    void tagsPollsAndEditReasonsGoThroughTheSameFilter() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String memberToken = login(registerNamed("etiquetado"), "Serenidad123");
        createFilter(admin, "zarandajametadato", "BLOCK");

        // A poll question or option with the word never opens the thread (S-84).
        postAs("/api/categories/desahogo/threads", memberToken, """
                {"title":"Hilo con encuesta filtrada","content":"Mensaje inicial limpio.",
                 "poll":{"question":"¿Zarandajametadato o no?","options":["Sí","No"]}}
                """).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(containsString("en la encuesta")));
        postAs("/api/categories/desahogo/threads", memberToken, """
                {"title":"Hilo con encuesta filtrada","content":"Mensaje inicial limpio.",
                 "poll":{"question":"¿Qué prefieres?","options":["zarandajametadato","No"]}}
                """).andExpect(status().isBadRequest());

        // A coined tag is a public page: refused on creation and on the later edit.
        postAs("/api/categories/desahogo/threads", memberToken, """
                {"title":"Hilo con etiqueta filtrada","content":"Mensaje inicial limpio.",
                 "tags":["calma","Zarandajametadato"]}
                """).andExpect(status().isBadRequest());
        long threadId = createThread(memberToken, "desahogo", "Hilo de los metadatos", "Mensaje inicial limpio.");
        putAs("/api/threads/" + threadId + "/tags", memberToken, "{\"tags\":[\"zarandajametadato\"]}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(containsString("en las etiquetas")));
        putAs("/api/threads/" + threadId + "/tags", memberToken, "{\"tags\":[\"calma\"]}")
                .andExpect(status().isOk());
        assertThat(jsonOf(getAs("/api/tags", memberToken)).toString()).doesNotContain("zarandajametadato");

        // The edit reason is printed under the message: a match refuses the edit.
        long postId = jsonOf(getAs("/api/threads/" + threadId, memberToken))
                .path("posts").path("items").get(0).path("id").asLong();
        putAs("/api/posts/" + postId, memberToken,
                "{\"content\":\"Mensaje inicial corregido.\",\"reason\":\"zarandajametadato\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(containsString("en el motivo de la edición")));
        putAs("/api/posts/" + postId, memberToken,
                "{\"content\":\"Mensaje inicial corregido.\",\"reason\":\"una errata\"}")
                .andExpect(status().isOk());
    }

    @Test
    void theStaffIsNeverScreened() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        createFilter(admin, "zarandajaequipo", "BLOCK");

        long threadId = createThread(admin, "desahogo", "Hilo abierto por el equipo",
                "Mensaje inicial sin la palabra filtrada");

        // the team writes about the very things the filters look for
        postAs("/api/threads/" + threadId + "/posts", admin,
                "{\"content\":\"Aviso del equipo sobre zarandajaequipo\"}")
                .andExpect(status().isCreated());

        JsonNode filters = jsonOf(getAs("/api/admin/word-filters", admin));
        assertThat(hitsOf(filters, filterIdOf(filters, "zarandajaequipo"))).isZero();
    }

    @Test
    void aDisabledFilterStopsScreeningUntilItIsEnabledAgain() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("desactivado");
        String memberToken = login(member, "Serenidad123");

        long threadId = createThread(memberToken, "desahogo", "Hilo del filtro desactivable",
                "Mensaje inicial sin la palabra filtrada");
        long filterId = createFilter(admin, "zarandajapausa", "BLOCK");

        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Texto con zarandajapausa dentro\"}")
                .andExpect(status().isBadRequest());

        putAs("/api/admin/word-filters/" + filterId + "/enabled", admin, "{\"enabled\":false}")
                .andExpect(status().isOk());

        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Texto con zarandajapausa dentro\"}")
                .andExpect(status().isCreated());
    }

    @Test
    void onlyAdministratorsManageTheRuleset() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("sinpermiso");
        String memberToken = login(member, "Serenidad123");

        createFilter(admin, "zarandajapermiso", "QUARANTINE");

        getAs("/api/admin/word-filters", memberToken).andExpect(status().isForbidden());
        postAs("/api/admin/word-filters", memberToken, "{\"pattern\":\"otro\",\"action\":\"BLOCK\"}")
                .andExpect(status().isForbidden());
        getAs("/api/admin/word-filters", null).andExpect(status().isUnauthorized());
    }

    @Test
    void aPatternCannotBeCreatedTwiceAndCanBeRemoved() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);

        long filterId = createFilter(admin, "zarandajaduplicada", "QUARANTINE");

        // patterns are stored lowercased, so a different casing is a duplicate
        postAs("/api/admin/word-filters", admin, "{\"pattern\":\"ZARANDAJADUPLICADA\",\"action\":\"BLOCK\"}")
                .andExpect(status().isConflict());

        deleteAs("/api/admin/word-filters/" + filterId, admin).andExpect(status().isNoContent());

        JsonNode filters = jsonOf(getAs("/api/admin/word-filters", admin));
        assertThat(filterIdOf(filters, "zarandajaduplicada")).isZero();
    }

    @Test
    void creatingAndRemovingARuleIsAudited() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        long filterId = createFilter(admin, "zarandajaauditoria", "BLOCK");
        deleteAs("/api/admin/word-filters/" + filterId, admin).andExpect(status().isNoContent());

        JsonNode log = jsonOf(getAs("/api/moderation/log?size=100", admin));
        String rendered = log.toString();
        assertThat(rendered).contains("WORD_FILTER_CREATED").contains("WORD_FILTER_REMOVED");
        assertThat(rendered).contains("zarandajaauditoria");
    }

    @Test
    void rejectingAQuarantinedOpeningMessageRemovesTheWholeThread() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("rechazo");
        String memberToken = login(member, "Serenidad123");
        createFilter(admin, "zarandajarechazo", "QUARANTINE");

        // the opening message is held, so the thread exists but stays invisible
        long threadId = jsonOf(postAs("/api/categories/habitos/threads", memberToken,
                "{\"title\":\"Hilo retenido por el filtro\",\"content\":\"Mensaje inicial con zarandajarechazo\"}"))
                .path("id").asLong();
        long postId = quarantinedPostOf(jsonOf(getAs("/api/moderation/quarantine", admin)), threadId);
        assertThat(postId).isGreaterThan(0);

        postAs("/api/moderation/quarantine/" + postId + "/reject", admin, null)
                .andExpect(status().isNoContent());

        // the thread had no other message, so it goes with the rejected one and
        // the counter of the author stops counting a message that is not there
        getAs("/api/threads/" + threadId, null).andExpect(status().isNotFound());
        assertThat(jsonOf(getAs("/api/members/" + member, null)).path("member").path("postCount").asLong())
                .isZero();
    }

    private long quarantinedPostOf(JsonNode queue, long threadId) {
        for (JsonNode item : queue) {
            if (item.path("threadId").asLong() == threadId) {
                return item.path("postId").asLong();
            }
        }
        return 0L;
    }

    @Test
    void bothQuarantineVerdictsReachTheAuthor() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("veredicto");
        String memberToken = login(member, "Serenidad123");
        createFilter(admin, "zarandajaveredicto", "QUARANTINE");
        long threadId = createThread(memberToken, "desahogo", "Hilo de los dos veredictos",
                "Mensaje inicial sin la palabra filtrada");

        JsonNode approved = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Primera con zarandajaveredicto dentro\"}"));
        JsonNode rejected = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Segunda con zarandajaveredicto dentro\"}"));
        assertThat(unreadOf(memberToken)).isZero();

        postAs("/api/moderation/quarantine/" + approved.path("id").asLong() + "/approve", admin, null)
                .andExpect(status().isNoContent());
        // the approval names the message, now visible: the bell opens its page
        JsonNode ok = jsonOf(getAs("/api/notifications", memberToken)).path("items").get(0);
        assertThat(ok.path("type").asText()).isEqualTo("THREAD_MODERATED");
        // the verdict is signed by the team, not by a person (S-36)
        assertThat(ok.path("actorUsername").isNull()).isTrue();
        assertThat(ok.path("message").asText()).contains("ya es visible");
        assertThat(ok.path("postKey").asText()).isEqualTo(approved.path("publicKey").asText());

        postAs("/api/moderation/quarantine/" + rejected.path("id").asLong() + "/reject", admin, null)
                .andExpect(status().isNoContent());
        // the rejection used to be signed by the author and dropped as self-addressed
        JsonNode ko = jsonOf(getAs("/api/notifications", memberToken)).path("items").get(0);
        assertThat(ko.path("type").asText()).isEqualTo("THREAD_MODERATED");
        assertThat(ko.path("message").asText()).contains("fue retirado");
        assertThat(ko.path("threadId").asLong()).isEqualTo(threadId);
        assertThat(ko.path("postId").isNull()).isTrue();
        assertThat(unreadOf(memberToken)).isEqualTo(2);
    }

    @Test
    void anEditGoesThroughTheSameScreeningAsANewMessage() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("edicion");
        String memberToken = login(member, "Serenidad123");
        createFilter(admin, "zarandajaedicionbloqueo", "BLOCK");
        createFilter(admin, "zarandajaedicionretenida", "QUARANTINE");
        long threadId = createThread(memberToken, "desahogo", "Hilo de la edición filtrada",
                "Mensaje inicial sin la palabra filtrada");
        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Una respuesta limpia al principio\"}"));
        long postId = reply.path("id").asLong();
        long openingId = jsonOf(getAs("/api/threads/" + threadId, memberToken)).path("posts").path("items").get(0)
                .path("id").asLong();

        // A BLOCK rule refuses the edit and the message stays as it was.
        putAs("/api/posts/" + postId, memberToken,
                "{\"content\":\"Ahora con zarandajaedicionbloqueo dentro\"}").andExpect(status().isBadRequest());
        JsonNode unchanged = jsonOf(getAs("/api/threads/" + threadId, memberToken)).path("posts").path("items")
                .get(1);
        assertThat(unchanged.path("content").asText()).isEqualTo("Una respuesta limpia al principio");

        // A QUARANTINE rule on the opening message asks for a rewording instead.
        putAs("/api/posts/" + openingId, memberToken,
                "{\"content\":\"Apertura con zarandajaedicionretenida dentro\"}").andExpect(status().isBadRequest());

        // The same rule on a reply holds it: the thread loses the reply until a verdict.
        long repliesBefore = jsonOf(getAs("/api/threads/" + threadId, admin)).path("replyCount").asLong();
        JsonNode held = jsonOf(putAs("/api/posts/" + postId, memberToken,
                "{\"content\":\"Respuesta con zarandajaedicionretenida dentro\"}").andExpect(status().isOk()));
        assertThat(held.path("quarantined").asBoolean()).isTrue();
        assertThat(findPostId(jsonOf(getAs("/api/moderation/quarantine", admin)), postId)).isTrue();
        assertThat(jsonOf(getAs("/api/threads/" + threadId, admin)).path("replyCount").asLong())
                .isEqualTo(repliesBefore - 1);
        postAs("/api/moderation/quarantine/" + postId + "/approve", admin, null).andExpect(status().isNoContent());
        assertThat(jsonOf(getAs("/api/threads/" + threadId, admin)).path("replyCount").asLong())
                .isEqualTo(repliesBefore);
    }

    @Test
    void theTitleOfANewThreadIsScreenedWithItsOpeningMessage() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("titular");
        String memberToken = login(member, "Serenidad123");
        createFilter(admin, "zarandajatitulobloqueo", "BLOCK");
        createFilter(admin, "zarandajatitulorevision", "QUARANTINE");

        // a forbidden title refuses the whole thread: nothing is left behind
        postAs("/api/categories/desahogo/threads", memberToken, """
                {"title":"Vendo zarandajatitulobloqueo barato","content":"Mensaje inicial sin la palabra filtrada"}
                """).andExpect(status().isBadRequest());
        JsonNode listing = jsonOf(getAs("/api/categories/desahogo/threads", memberToken));
        assertThat(listing.toString()).doesNotContain("zarandajatitulobloqueo");

        // a title to review holds the opening, and the thread waits with it
        JsonNode held = jsonOf(postAs("/api/categories/desahogo/threads", memberToken, """
                {"title":"Duda sobre zarandajatitulorevision","content":"Mensaje inicial sin la palabra filtrada"}
                """).andExpect(status().isCreated()));
        assertThat(held.path("awaitingReview").asBoolean()).isTrue();
        assertThat(held.path("posts").path("items").get(0).path("quarantined").asBoolean()).isTrue();
        String other = login(registerNamed("lector"), "Serenidad123");
        getAs("/api/threads/" + held.path("id").asLong(), other).andExpect(status().isNotFound());

        // a clean title with the same clean opening goes straight through
        JsonNode open = jsonOf(postAs("/api/categories/desahogo/threads", memberToken, """
                {"title":"Duda sin palabras filtradas","content":"Mensaje inicial sin la palabra filtrada"}
                """).andExpect(status().isCreated()));
        assertThat(open.path("awaitingReview").asBoolean()).isFalse();
    }

    @Test
    void theWallRefusesWhatItCannotHold() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        String member = registerNamed("murista");
        String memberToken = login(member, "Serenidad123");
        createFilter(admin, "zarandajamurobloqueo", "BLOCK");
        createFilter(admin, "zarandajamurorevision", "QUARANTINE");

        // both verdicts refuse: the wall has no quarantine to hold a message in
        postAs("/api/members/" + member + "/wall", memberToken, "{\"body\":\"Hola zarandajamurobloqueo\"}")
                .andExpect(status().isBadRequest());
        JsonNode reworded = jsonOf(postAs("/api/members/" + member + "/wall", memberToken,
                "{\"body\":\"Hola zarandajamurorevision\"}").andExpect(status().isBadRequest()));
        assertThat(reworded.path("detail").asText()).contains("reformúlala");
        assertThat(jsonOf(getAs("/api/members/" + member + "/wall", null)).path("items")).isEmpty();

        // a clean message goes through; its comments and edits are screened the same way
        long postId = jsonOf(postAs("/api/members/" + member + "/wall", memberToken, "{\"body\":\"Hola a todos\"}")
                .andExpect(status().isCreated())).path("id").asLong();
        postAs("/api/profile-posts/" + postId + "/comments", memberToken,
                "{\"body\":\"Comentario con zarandajamurobloqueo\"}").andExpect(status().isBadRequest());
        putAs("/api/profile-posts/" + postId, memberToken, "{\"body\":\"Editado con zarandajamurorevision\"}")
                .andExpect(status().isBadRequest());
        JsonNode wall = jsonOf(getAs("/api/members/" + member + "/wall", null));
        assertThat(wall.path("items").get(0).path("body").asText()).isEqualTo("Hola a todos");
        assertThat(wall.path("items").get(0).path("comments")).isEmpty();

        // the team is exempt here too
        postAs("/api/profile-posts/" + postId + "/comments", admin,
                "{\"body\":\"Nota del equipo sobre zarandajamurobloqueo\"}").andExpect(status().isCreated());
    }

    private long unreadOf(String token) throws Exception {
        return jsonOf(getAs("/api/notifications/unread-count", token)).path("count").asLong();
    }

    private long createFilter(String admin, String pattern, String action) throws Exception {
        JsonNode created = jsonOf(postAs("/api/admin/word-filters", admin,
                "{\"pattern\":\"" + pattern + "\",\"action\":\"" + action + "\"}"));
        // the rule is stored exactly as the matcher will compare it
        assertThat(created.path("pattern").asText()).isEqualTo(WordMatcher.normalize(pattern));
        assertThat(created.path("action").asText()).isEqualTo(action);
        assertThat(created.path("enabled").asBoolean()).isTrue();
        // the row just created already answers with its author, like the list will
        assertThat(created.path("createdByUsername").asText()).isEqualTo("admin");
        return created.path("id").asLong();
    }

    private long filterIdOf(JsonNode filters, String pattern) {
        for (JsonNode filter : filters) {
            if (filter.path("pattern").asText().equals(pattern)) {
                return filter.path("id").asLong();
            }
        }
        return 0L;
    }

    private long hitsOf(JsonNode filters, long filterId) {
        for (JsonNode filter : filters) {
            if (filter.path("id").asLong() == filterId) {
                return filter.path("hits").asLong();
            }
        }
        return -1L;
    }

    private boolean findPostId(JsonNode queue, long postId) {
        for (JsonNode item : queue) {
            if (item.path("postId").asLong() == postId) {
                return true;
            }
        }
        return false;
    }
}
