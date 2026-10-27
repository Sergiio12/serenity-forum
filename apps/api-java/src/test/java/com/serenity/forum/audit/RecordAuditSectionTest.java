package com.serenity.forum.audit;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The audit sections of the administration (ADR 0006, phase 4): what was deleted,
 * the card of one row and what moved inside a window of time.
 *
 * <p>They are read-only and they are for administrators only. The staff keeps the
 * moderation queue and the restoration of hidden threads, but does not see the
 * trail of who deleted what —that is decision 2 of the ADR, and it is asserted
 * here because it is the kind of thing that erodes silently.</p>
 */
class RecordAuditSectionTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final String ADMIN = "admin";
    private static final String STAFF = "EquipoSerenidad";

    @Test
    void deletedContentIsListedForAdministratorsAndNobodyElse() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String staff = login(STAFF, DEMO_PASSWORD);
        String member = registerNamed("auditado");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo que la auditoría ve",
                "Mensaje inicial del hilo auditado.");

        deleteAs("/api/threads/" + threadId, staff).andExpect(status().isOk());

        JsonNode deleted = jsonOf(getAs("/api/admin/records/deleted?entity=forum_threads", admin));
        JsonNode row = find(deleted.path("items"), threadId);
        assertThat(row).isNotNull();
        assertThat(row.path("entity").asText()).isEqualTo("forum_threads");
        assertThat(row.path("deleted").asBoolean()).isTrue();
        assertThat(row.path("deletedBy").asText()).isEqualTo(STAFF);
        assertThat(row.path("deletedAt").asText()).isNotEmpty();
        assertThat(row.path("label").asText()).contains("Hilo que la auditoría ve").contains(member);

        // The same rows the board can no longer load, hidden behind the role.
        getAs("/api/admin/records/deleted?entity=forum_threads", staff).andExpect(status().isForbidden());
        getAs("/api/admin/records/deleted?entity=forum_threads", memberToken).andExpect(status().isForbidden());
        getAs("/api/admin/records/deleted?entity=forum_threads", null).andExpect(status().isUnauthorized());
    }

    @Test
    void deletedRowsCanBeNarrowedByWhoDeletedThemAndSinceWhen() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String staff = login(STAFF, DEMO_PASSWORD);
        String memberToken = login(registerNamed("filtrable"), "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo filtrable por actor",
                "Mensaje inicial del hilo filtrable.");
        deleteAs("/api/threads/" + threadId, staff).andExpect(status().isOk());

        String base = "/api/admin/records/deleted?entity=forum_threads";
        assertThat(idsOf(jsonOf(getAs(base + "&actor=" + STAFF, admin)))).contains(threadId);
        assertThat(idsOf(jsonOf(getAs(base + "&actor=" + ADMIN, admin)))).doesNotContain(threadId);
        // A member that does not exist has deleted nothing: an empty answer, not an error.
        assertThat(jsonOf(getAs(base + "&actor=nadie_con_ese_nombre", admin)).path("items").size()).isZero();

        assertThat(idsOf(jsonOf(getAs(base + "&since=2000-01-01T00:00:00Z", admin)))).contains(threadId);
        assertThat(jsonOf(getAs(base + "&since=2999-01-01T00:00:00Z", admin)).path("items").size()).isZero();

        // The envelope paginates like every other list of the API.
        JsonNode page = jsonOf(getAs(base + "&page=0&size=1", admin));
        assertThat(page.path("size").asInt()).isEqualTo(1);
        assertThat(page.path("items").size()).isLessThanOrEqualTo(1);
        assertThat(page.path("totalElements").asLong()).isGreaterThanOrEqualTo(1L);
    }

    @Test
    void theCardOfARowAnswersWhetherTheBoardCanStillLoadItOrNot() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("ficha");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo de la ficha",
                "Mensaje inicial de la ficha.");
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Respuesta que su autor retirará.\"}").andExpect(status().isCreated());
        long replyId = postIdOf(threadId, memberToken, "Respuesta que su autor retirará");

        // A live row has a card too: the sections are not only about the dead.
        JsonNode alive = jsonOf(getAs("/api/admin/records/forum_threads/" + threadId, admin));
        assertThat(alive.path("deleted").asBoolean()).isFalse();
        assertThat(alive.path("createdBy").asText()).isEqualTo(member);
        assertThat(alive.path("deletedAt").isMissingNode() || alive.path("deletedAt").isNull()).isTrue();
        // The thread was touched when its reply landed, and the trail names who did it.
        assertThat(alive.path("updatedAt").isNull()).isFalse();
        assertThat(alive.path("updatedBy").asText()).isEqualTo(member);

        deleteAs("/api/posts/" + replyId, memberToken).andExpect(status().is2xxSuccessful());

        JsonNode gone = jsonOf(getAs("/api/admin/records/posts/" + replyId, admin));
        assertThat(gone.path("deleted").asBoolean()).isTrue();
        assertThat(gone.path("deletedBy").asText()).isEqualTo(member);
        assertThat(gone.path("label").asText()).contains(member);
        // The thread is still alive and its card says so.
        assertThat(jsonOf(getAs("/api/admin/records/forum_threads/" + threadId, admin)).path("deleted").asBoolean())
                .isFalse();

        // An unknown kind of record and an unknown row answer with a 404, not a 500:
        // the table name is validated against the whitelist before it reaches a query.
        getAs("/api/admin/records/no_existe/1", admin).andExpect(status().isNotFound());
        getAs("/api/admin/records/posts/99999999", admin).andExpect(status().isNotFound());
        getAs("/api/admin/records/deleted?entity=no_existe", admin).andExpect(status().isNotFound());
    }

    @Test
    void theChangesWindowShowsWhoTouchedWhatAndLeavesPrivateTextOut() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("cambios");
        String memberToken = login(member, "Serenidad123");
        long threadId = createThread(memberToken, "desahogo", "Hilo de la ventana de cambios",
                "Mensaje inicial de la ventana.");
        postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Respuesta que su autor edita.\"}").andExpect(status().isCreated());
        long replyId = postIdOf(threadId, memberToken, "Respuesta que su autor edita");
        Instant before = Instant.now().minusSeconds(5);

        putAs("/api/posts/" + replyId, memberToken, "{\"content\":\"Respuesta editada por su autor.\"}")
                .andExpect(status().isOk());

        JsonNode changes = jsonOf(getAs("/api/admin/records/changes?entity=posts&since=" + before, admin));
        JsonNode edited = find(changes, replyId);
        assertThat(edited).isNotNull();
        assertThat(edited.path("updatedBy").asText()).isEqualTo(member);
        assertThat(edited.path("label").asText()).contains("Respuesta editada por su autor");

        // Deleting is a modification too, so the window keeps showing the row.
        deleteAs("/api/posts/" + replyId, memberToken).andExpect(status().is2xxSuccessful());
        JsonNode after = jsonOf(getAs("/api/admin/records/changes?entity=posts&since=" + before, admin));
        JsonNode deleted = find(after, replyId);
        assertThat(deleted).isNotNull();
        assertThat(deleted.path("deleted").asBoolean()).isTrue();
        assertThat(deleted.path("deletedBy").asText()).isEqualTo(member);

        // The summaries never carry addresses or credentials.
        JsonNode accounts = jsonOf(getAs("/api/admin/records/changes?entity=users", admin));
        assertThat(accounts.toString()).doesNotContain("@serenity.local").doesNotContain("password");
    }

    @Test
    void aDismissedPrivateMessageNoticeDoesNotNameTheConversation() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);
        String member = registerNamed("reservada");
        String memberToken = login(member, "Serenidad123");
        String friend = registerNamed("confidente");
        postAs("/api/conversations", login(friend, "Serenidad123"), """
                {"title":"Lo que no cuento en casa","recipients":["%s"],"message":"Hola, ¿cómo vas?"}"""
                .formatted(member)).andExpect(status().isCreated());
        JsonNode notice = jsonOf(getAs("/api/notifications", memberToken)).path("items").get(0);
        assertThat(notice.path("type").asText()).isEqualTo("MESSAGE");
        long noticeId = notice.path("id").asLong();

        deleteAs("/api/notifications/" + noticeId, memberToken).andExpect(status().isNoContent());

        // The summary says what kind of notice it was; the conversation title is not public (S-105).
        JsonNode deleted = jsonOf(getAs("/api/admin/records/deleted?entity=notifications", admin));
        JsonNode row = find(deleted.path("items"), noticeId);
        assertThat(row).isNotNull();
        assertThat(row.path("label").asText()).contains("MESSAGE").contains("conversación privada")
                .doesNotContain("Lo que no cuento");
        assertThat(jsonOf(getAs("/api/admin/records/notifications/" + noticeId, admin)).path("label").asText())
                .doesNotContain("Lo que no cuento");
    }

    @Test
    void theSelectorSaysWhatCanBeInspected() throws Exception {
        String admin = login(ADMIN, DEMO_PASSWORD);

        JsonNode entities = jsonOf(getAs("/api/admin/records/entities", admin));
        assertThat(entities.size()).isEqualTo(RecordEntity.values().length);
        List<String> tables = new ArrayList<>();
        for (JsonNode entity : entities) {
            tables.add(entity.path("entity").asText());
            assertThat(entity.path("title").asText()).isNotEmpty();
        }
        assertThat(tables).contains("posts", "forum_threads", "profile_posts", "conversation_messages",
                "notifications", "word_filters", "member_notes", "users");

        getAs("/api/admin/records/entities", login(STAFF, DEMO_PASSWORD)).andExpect(status().isForbidden());
    }

    // ---- helpers -------------------------------------------------------

    private JsonNode find(JsonNode items, long id) {
        for (JsonNode item : items) {
            if (item.path("id").asLong() == id) {
                return item;
            }
        }
        return null;
    }

    private List<Long> idsOf(JsonNode page) {
        List<Long> ids = new ArrayList<>();
        for (JsonNode item : page.path("items")) {
            ids.add(item.path("id").asLong());
        }
        return ids;
    }

    private long postIdOf(long threadId, String token, String content) throws Exception {
        for (JsonNode item : jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items")) {
            if (item.path("content").asText().contains(content)) {
                return item.path("id").asLong();
            }
        }
        throw new AssertionError("Ningún mensaje del hilo " + threadId + " contiene «" + content + "»");
    }
}
