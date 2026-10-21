package com.serenity.forum.moderation;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The anti-spam quarantine of fresh accounts, with the threshold the test
 * profile otherwise disables. What it promises: a newcomer stays under review
 * until the staff has approved that many messages —attempts do not count—,
 * nothing held moves a counter the community can see, and a thread whose
 * opening is held does not exist for the community until it is approved.
 */
@TestPropertySource(properties = "serenity.moderation.quarantine-first-posts=2")
class NewcomerQuarantineFlowTest extends BaseIntegrationTest {

    private static final String ADMIN_PASSWORD = "Serenidad2026";

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @Test
    @DisplayName("the quarantine queue costs the same whatever its length")
    void theQuarantineQueueCostsTheSameWhateverItsLength() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String veteran = login("piano_y_lluvia", ADMIN_PASSWORD);
        long threadId = createThread(veteran, "desahogo", "Hilo con seis recién llegados",
                "Mensaje inicial de una cuenta con historial.");
        for (int i = 0; i < 6; i++) {
            String newcomer = login(registerNamed("colanueva" + i), "Serenidad123");
            postAs("/api/threads/" + threadId + "/posts", newcomer,
                    "{\"content\":\"Primer mensaje retenido numero " + i + " para medir la cola.\"}")
                    .andExpect(status().isCreated());
        }

        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.clear();
        JsonNode queue = jsonOf(getAs("/api/moderation/quarantine", admin));
        long statements = statistics.getPrepareStatementCount();

        assertThat(queue.size()).isGreaterThanOrEqualTo(6);
        // The moderator and their permission, the held messages with thread
        // and author in one read, and the settings of the authors once
        // (measured: 5). It used to load each author and each thread lazily
        // and read the settings of every author separately (measured: 17
        // with six).
        assertThat(statements).as("quarantine queue of six").isLessThanOrEqualTo(6);
    }

    @Test
    @DisplayName("a fresh account promoted to the staff is never held by the anti-spam rule")
    void staffAreNeverHeldWhateverTheirHistory() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String veteran = login("piano_y_lluvia", ADMIN_PASSWORD);
        long threadId = createThread(veteran, "desahogo", "Hilo para una moderadora recién nombrada",
                "Mensaje inicial de una cuenta con historial.");
        String promoted = registerNamed("modnueva");
        putAs("/api/moderation/users/" + promoted + "/role", admin, "{\"role\":\"STAFF\"}")
                .andExpect(status().isOk());
        String promotedToken = login(promoted, "Serenidad123");

        // No approved message yet, threshold of two: a member would be held.
        // The team moderates the queue; it cannot be in it.
        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", promotedToken,
                "{\"content\":\"Primer mensaje de una moderadora recién nombrada.\"}")
                .andExpect(status().isCreated()));
        assertThat(reply.path("quarantined").asBoolean()).isFalse();
        assertThat(memberPostCount(promoted)).isEqualTo(1);
        // Other flows of the suite may leave held messages behind: what matters
        // is that none of them is hers.
        JsonNode queue = jsonOf(getAs("/api/moderation/quarantine", admin));
        for (JsonNode held : queue) {
            assertThat(held.path("author").path("username").asText()).isNotEqualTo(promoted);
        }
    }

    @Test
    @DisplayName("held replies do not count and the threshold measures approvals, not attempts")
    void heldRepliesAreNotCountedUntilApproved() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String veteran = login("piano_y_lluvia", ADMIN_PASSWORD);
        long threadId = createThread(veteran, "desahogo", "Hilo abierto por una cuenta veterana",
                "Mensaje inicial de una cuenta con historial.");
        long repliesBefore = jsonOf(getAs("/api/threads/" + threadId, null)).path("replyCount").asLong();

        String newcomer = registerNamed("novato");
        String newcomerToken = login(newcomer, "Serenidad123");
        // four attempts with a threshold of two: without approvals, all four stay held
        long[] held = new long[4];
        for (int i = 0; i < held.length; i++) {
            JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", newcomerToken,
                    "{\"content\":\"Respuesta número " + i + " de una cuenta recién llegada.\"}")
                    .andExpect(status().isCreated()));
            assertThat(reply.path("quarantined").asBoolean()).as("attempt %d", i).isTrue();
            held[i] = reply.path("id").asLong();
        }

        // nothing the community can read has changed
        JsonNode publicView = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(publicView.path("replyCount").asLong()).isEqualTo(repliesBefore);
        assertThat(publicView.path("posts").path("totalElements").asLong()).isEqualTo(repliesBefore + 1);
        assertThat(memberPostCount(newcomer)).isZero();
        // the author sees their own held messages in place, and the same honest counter
        JsonNode ownView = jsonOf(getAs("/api/threads/" + threadId, newcomerToken));
        assertThat(ownView.path("posts").path("totalElements").asLong()).isEqualTo(repliesBefore + 1 + held.length);
        assertThat(ownView.path("replyCount").asLong()).isEqualTo(repliesBefore);

        // approving two of them counts them; rejecting one leaves everything as it was
        postAs("/api/moderation/quarantine/" + held[0] + "/approve", admin, null).andExpect(status().isNoContent());
        postAs("/api/moderation/quarantine/" + held[1] + "/approve", admin, null).andExpect(status().isNoContent());
        postAs("/api/moderation/quarantine/" + held[2] + "/reject", admin, null).andExpect(status().isNoContent());
        JsonNode after = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(after.path("replyCount").asLong()).isEqualTo(repliesBefore + 2);
        assertThat(after.path("posts").path("totalElements").asLong()).isEqualTo(repliesBefore + 3);
        assertThat(memberPostCount(newcomer)).isEqualTo(2);

        // two approved messages: the newcomer is past the threshold and publishes directly
        JsonNode free = jsonOf(postAs("/api/threads/" + threadId + "/posts", newcomerToken,
                "{\"content\":\"Quinta respuesta, ya con dos mensajes aprobados.\"}").andExpect(status().isCreated()));
        assertThat(free.path("quarantined").asBoolean()).isFalse();
        assertThat(jsonOf(getAs("/api/threads/" + threadId, null)).path("replyCount").asLong())
                .isEqualTo(repliesBefore + 3);
        assertThat(memberPostCount(newcomer)).isEqualTo(3);
    }

    @Test
    @DisplayName("a thread whose opening is held does not exist for the community until approved")
    void aThreadWithAHeldOpeningStaysPrivateUntilApproved() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String newcomer = registerNamed("apertura");
        String newcomerToken = login(newcomer, "Serenidad123");
        String title = "Primer hilo de una cuenta recién llegada " + System.nanoTime() % 100000;

        JsonNode created = jsonOf(postAs("/api/categories/desahogo/threads", newcomerToken,
                "{\"title\":\"" + title + "\",\"content\":\"Mensaje inicial retenido por la cuarentena.\"}")
                .andExpect(status().isCreated()));
        long threadId = created.path("id").asLong();
        long postId = created.path("posts").path("items").get(0).path("id").asLong();
        assertThat(created.path("posts").path("items").get(0).path("quarantined").asBoolean()).isTrue();

        // author and staff open it; a guest and another member get the same 404 as for a deleted thread
        getAs("/api/threads/" + threadId, newcomerToken).andExpect(status().isOk());
        getAs("/api/threads/" + threadId, admin).andExpect(status().isOk());
        getAs("/api/threads/" + threadId, null).andExpect(status().isNotFound());
        getAs("/api/threads/" + threadId, login("piano_y_lluvia", ADMIN_PASSWORD)).andExpect(status().isNotFound());
        // and no listing names it
        assertThat(listsThread("/api/categories/desahogo/threads?size=50", threadId)).isFalse();
        assertThat(listsThread("/api/threads/trending", threadId)).isFalse();
        assertThat(memberPostCount(newcomer)).isZero();
        // and nobody replies under it yet, so a rejection always takes the whole thread
        postAs("/api/threads/" + threadId + "/posts", admin, "{\"content\":\"Bienvenida del equipo.\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/threads/" + threadId + "/posts", newcomerToken, "{\"content\":\"Me respondo a mí.\"}")
                .andExpect(status().isBadRequest());

        postAs("/api/moderation/quarantine/" + postId + "/approve", admin, null).andExpect(status().isNoContent());

        JsonNode visible = jsonOf(getAs("/api/threads/" + threadId, null).andExpect(status().isOk()));
        assertThat(visible.path("replyCount").asLong()).isZero();
        assertThat(visible.path("posts").path("totalElements").asLong()).isEqualTo(1);
        assertThat(listsThread("/api/categories/desahogo/threads?size=50", threadId)).isTrue();
        assertThat(memberPostCount(newcomer)).isEqualTo(1);
    }

    private boolean listsThread(String uri, long threadId) throws Exception {
        JsonNode body = jsonOf(getAs(uri, null));
        JsonNode rows = body.isArray() ? body : body.path("items");
        for (JsonNode row : rows) {
            if (row.path("id").asLong() == threadId) {
                return true;
            }
        }
        return false;
    }

    private long memberPostCount(String username) throws Exception {
        return jsonOf(getAs("/api/members/" + username, null)).path("member").path("postCount").asLong();
    }
}
