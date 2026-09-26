package com.serenity.forum.category;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The "latest reply" of the index and of the board listings names the newest
 * message the community can read, and the activity stamp of a thread follows
 * that same message. Before this, the index credited the last word of every
 * board to whoever opened the thread, the stamp never moved back when the last
 * reply was deleted, and a reply still held in the quarantine lit the board up
 * as unread for readers who could not see it.
 *
 * <p>Every test opens its own board: the Spring context is shared across test
 * classes and the seeded boards receive threads from other tests, so the
 * latest message of a seeded board is not stable.</p>
 */
class LatestReplyFlowTest extends BaseIntegrationTest {

    private static final String ADMIN_PASSWORD = "Serenidad2026";

    @Test
    @DisplayName("the index credits the latest reply to its author and links to the message")
    void indexNamesTheAuthorOfTheLatestVisibleMessage() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String board = openBoard(admin, "Último mensaje real");
        String opener = register("ultimoabre");
        String replier = register("ultimoresp");

        long threadId = createThread(opener, board, "Hilo con una respuesta ajena", "Mensaje inicial del hilo.");
        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", replier,
                "{\"content\":\"La última palabra la tiene otra persona.\"}").andExpect(status().isCreated()));

        JsonNode latest = boardOf(board).path("latestPost");
        assertThat(latest.path("threadId").asLong()).isEqualTo(threadId);
        assertThat(latest.path("authorUsername").asText()).isEqualTo(usernameOf(replier));
        assertThat(latest.path("postId").asLong()).isEqualTo(reply.path("id").asLong());
        assertThat(latest.path("postKey").asText()).isEqualTo(reply.path("publicKey").asText());

        // the board listing carries the same two facts per row
        JsonNode row = jsonOf(getAs("/api/categories/" + board + "/threads", null)).path("items").get(0);
        assertThat(row.path("id").asLong()).isEqualTo(threadId);
        assertThat(row.path("lastPostAuthorUsername").asText()).isEqualTo(usernameOf(replier));
        assertThat(row.path("lastPostKey").asText()).isEqualTo(reply.path("publicKey").asText());
        // and the stamp is the instant of that message, not "now" at publish time
        assertThat(instantOf(row, "lastPostAt")).isCloseTo(instantOf(reply, "createdAt"), within(1, ChronoUnit.MICROS));
    }

    @Test
    @DisplayName("deleting the latest reply hands the last word back to the previous message")
    void deletingTheLatestReplyMovesTheStampBack() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String board = openBoard(admin, "Retroceso del sello");
        String opener = register("selloabre");
        String replier = register("selloresp");

        long threadId = createThread(opener, board, "Hilo cuya última respuesta se borra", "Mensaje inicial.");
        JsonNode first = jsonOf(postAs("/api/threads/" + threadId + "/posts", opener,
                "{\"content\":\"Respuesta del propio autor.\"}").andExpect(status().isCreated()));
        JsonNode second = jsonOf(postAs("/api/threads/" + threadId + "/posts", replier,
                "{\"content\":\"Respuesta que luego se borra.\"}").andExpect(status().isCreated()));
        assertThat(boardOf(board).path("latestPost").path("postId").asLong())
                .isEqualTo(second.path("id").asLong());

        deleteAs("/api/posts/" + second.path("id").asLong(), replier).andExpect(status().isNoContent());

        JsonNode latest = boardOf(board).path("latestPost");
        assertThat(latest.path("postId").asLong()).isEqualTo(first.path("id").asLong());
        assertThat(latest.path("authorUsername").asText()).isEqualTo(usernameOf(opener));
        assertThat(instantOf(latest, "at")).isCloseTo(instantOf(first, "createdAt"), within(1, ChronoUnit.MICROS));
        JsonNode row = jsonOf(getAs("/api/categories/" + board + "/threads", null)).path("items").get(0);
        assertThat(instantOf(row, "lastPostAt")).isCloseTo(instantOf(first, "createdAt"), within(1, ChronoUnit.MICROS));
        assertThat(row.path("lastPostKey").asText()).isEqualTo(first.path("publicKey").asText());
    }

    @Test
    @DisplayName("a held reply is not activity until the staff approves it")
    void aQuarantinedReplyDoesNotMoveTheStampUntilApproved() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String board = openBoard(admin, "Cuarentena sin ruido");
        String opener = register("cuarabre");
        String replier = register("cuarresp");
        postAs("/api/admin/word-filters", admin, "{\"pattern\":\"zarandajaultimo\",\"action\":\"QUARANTINE\"}")
                .andExpect(status().isCreated());

        long threadId = createThread(opener, board, "Hilo con respuesta retenida", "Mensaje inicial visible.");
        JsonNode opening = jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").get(0);
        // the reader has seen the board: from here on, only new visible content marks it unread
        String reader = register("cuarlector");
        postAs("/api/categories/" + board + "/visit", reader, null).andExpect(status().isOk());
        assertThat(boardOf(board, reader).path("unread").asBoolean()).isFalse();

        JsonNode held = jsonOf(postAs("/api/threads/" + threadId + "/posts", replier,
                "{\"content\":\"Texto con zarandajaultimo dentro.\"}").andExpect(status().isCreated()));
        assertThat(held.path("quarantined").asBoolean()).isTrue();

        // nothing the community can read has changed: same author, same instant, still read
        JsonNode before = boardOf(board, reader);
        assertThat(before.path("latestPost").path("authorUsername").asText()).isEqualTo(usernameOf(opener));
        assertThat(before.path("latestPost").path("postId").asLong()).isEqualTo(opening.path("id").asLong());
        assertThat(instantOf(before.path("latestPost"), "at"))
                .isCloseTo(instantOf(opening, "createdAt"), within(1, ChronoUnit.MICROS));
        assertThat(before.path("unread").asBoolean()).isFalse();

        postAs("/api/moderation/quarantine/" + held.path("id").asLong() + "/approve", admin, null)
                .andExpect(status().isNoContent());

        // approved: now it is the latest reply, and the board lights up for the reader
        JsonNode after = boardOf(board, reader);
        assertThat(after.path("latestPost").path("authorUsername").asText()).isEqualTo(usernameOf(replier));
        assertThat(after.path("latestPost").path("postKey").asText()).isEqualTo(held.path("publicKey").asText());
        assertThat(instantOf(after.path("latestPost"), "at"))
                .isCloseTo(instantOf(held, "createdAt"), within(1, ChronoUnit.MICROS));
        assertThat(after.path("unread").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("an opening still in quarantine keeps the thread out of the board until approved")
    void aHeldOpeningYieldsNoMessageLink() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String board = openBoard(admin, "Apertura retenida");
        String opener = register("aperturaret");
        postAs("/api/admin/word-filters", admin, "{\"pattern\":\"zarandajaapertura\",\"action\":\"QUARANTINE\"}")
                .andExpect(status().isCreated());

        long threadId = createThread(opener, board, "Hilo retenido de entrada",
                "Apertura con zarandajaapertura dentro.");

        // the board has nothing to preview and nothing to list: the thread is not public yet
        assertThat(boardOf(board).path("latestPost").isNull()).isTrue();
        assertThat(jsonOf(getAs("/api/categories/" + board + "/threads", null)).path("totalElements").asLong())
                .isZero();
        assertThat(boardOf(board).path("threadsCount").asLong()).isZero();

        JsonNode opening = jsonOf(getAs("/api/threads/" + threadId, opener)).path("posts").path("items").get(0);
        postAs("/api/moderation/quarantine/" + opening.path("id").asLong() + "/approve", admin, null)
                .andExpect(status().isNoContent());

        // approved: the preview names the opening and the board lists the thread
        JsonNode latest = boardOf(board).path("latestPost");
        assertThat(latest.path("threadId").asLong()).isEqualTo(threadId);
        assertThat(latest.path("postKey").asText()).isEqualTo(opening.path("publicKey").asText());
        assertThat(latest.path("authorUsername").asText()).isEqualTo(usernameOf(opener));
        JsonNode row = jsonOf(getAs("/api/categories/" + board + "/threads", null)).path("items").get(0);
        assertThat(row.path("id").asLong()).isEqualTo(threadId);
        assertThat(row.path("lastPostKey").asText()).isEqualTo(opening.path("publicKey").asText());
    }

    private String openBoard(String admin, String name) throws Exception {
        JsonNode forum = jsonOf(postAs("/api/categories/bienestar/forums", admin,
                "{\"name\":\"" + name + " " + System.nanoTime() % 100000 + "\",\"description\":\"Foro de prueba\"}")
                .andExpect(status().isCreated()));
        return forum.path("slug").asText();
    }

    private JsonNode boardOf(String slug) throws Exception {
        return boardOf(slug, null);
    }

    private JsonNode boardOf(String slug, String token) throws Exception {
        JsonNode detail = jsonOf(getAs("/api/categories/" + slug, token));
        JsonNode board = detail.path("forums").get(0);
        assertThat(board.path("slug").asText()).isEqualTo(slug);
        return board;
    }

    /**
     * The entity answers a fresh write with nanoseconds; the column keeps
     * microseconds and rounds. Every comparison allows that one microsecond.
     */
    private static Instant instantOf(JsonNode node, String field) {
        return Instant.parse(node.path(field).asText());
    }

    private String usernameOf(String token) throws Exception {
        return jsonOf(getAs("/api/auth/me", token)).path("username").asText();
    }
}
