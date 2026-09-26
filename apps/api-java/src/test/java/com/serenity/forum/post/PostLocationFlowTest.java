package com.serenity.forum.post;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Permalinks, and the visibility rule they surfaced.
 *
 * <p>{@code GET /api/posts/{ref}/location} exists so a link to a message can
 * open the page that contains it. The only property worth having is agreement:
 * the page it names must be the page the thread endpoint serves that message
 * on, for the same viewer and the same size. So every case here asks both
 * endpoints and compares, instead of trusting an arithmetic that a change of
 * order —pinned messages, the quarantine— would silently break.
 *
 * <p>Writing that check is how the second thing came out. A guest used to be
 * served the staff page of a thread, quarantine included, while a signed-in
 * member was not: the anti-spam hold was invisible to precisely the readers it
 * exists for. The cases at the end pin the corrected rule on the thread, on the
 * permalink and on the feed.
 */
class PostLocationFlowTest extends BaseIntegrationTest {

    private static final String ADMIN_PASSWORD = "Serenidad2026";
    private static final int PAGE = 15;

    @Test
    @DisplayName("every message of a long thread is located on the page that serves it")
    void locationAgreesWithTheThreadPages() throws Exception {
        String author = register("permaautor");
        long threadId = createThread(author, "desahogo", "Hilo largo para enlaces", "Mensaje inicial del hilo.");
        for (int i = 1; i <= 20; i++) {
            postAs("/api/threads/" + threadId + "/posts", author,
                    "{\"content\":\"Respuesta número " + i + " con texto suficiente.\"}")
                    .andExpect(status().isCreated());
        }

        List<String> keysInOrder = keysInReadingOrder(threadId, author);
        assertThat(keysInOrder).hasSize(21);

        for (int position = 0; position < keysInOrder.size(); position++) {
            JsonNode location = jsonOf(getAs("/api/posts/" + keysInOrder.get(position) + "/location", author)
                    .andExpect(status().isOk()));
            assertThat(location.path("threadId").asLong()).isEqualTo(threadId);
            assertThat(location.path("position").asLong()).as("position of #%d", position).isEqualTo(position);
            assertThat(location.path("page").asInt()).as("page of #%d", position).isEqualTo(position / PAGE);
            assertThat(location.path("pageSize").asInt()).isEqualTo(PAGE);
            assertThat(location.path("postKey").asText()).isEqualTo(keysInOrder.get(position));
            assertThat(location.path("threadKey").asText()).isNotBlank();
        }
    }

    @Test
    @DisplayName("the page follows the size the client asks for, within the ceiling")
    void pageFollowsTheRequestedSize() throws Exception {
        String author = register("permatam");
        long threadId = createThread(author, "desahogo", "Hilo para tamaños", "Mensaje inicial.");
        for (int i = 1; i <= 7; i++) {
            postAs("/api/threads/" + threadId + "/posts", author, "{\"content\":\"Respuesta " + i + " de prueba.\"}")
                    .andExpect(status().isCreated());
        }
        String last = keysInReadingOrder(threadId, author).get(7);

        assertThat(jsonOf(getAs("/api/posts/" + last + "/location?size=3", author)).path("page").asInt())
                .isEqualTo(2);
        JsonNode capped = jsonOf(getAs("/api/posts/" + last + "/location?size=100000", author));
        assertThat(capped.path("pageSize").asInt()).isEqualTo(100);
        assertThat(capped.path("page").asInt()).isZero();
    }

    @Test
    @DisplayName("a message is located by id or by public key, and a stranger gets a 404")
    void locatesByIdOrKey() throws Exception {
        String author = register("permaref");
        long threadId = createThread(author, "desahogo", "Hilo para referencias", "Mensaje inicial.");
        JsonNode first = jsonOf(getAs("/api/threads/" + threadId, author)).path("posts").path("items").get(0);

        assertThat(jsonOf(mockMvc.perform(get("/api/posts/" + first.path("id").asLong() + "/location")))
                .path("postKey").asText()).isEqualTo(first.path("publicKey").asText());
        assertThat(jsonOf(mockMvc.perform(get("/api/posts/" + first.path("publicKey").asText() + "/location")))
                .path("postId").asLong()).isEqualTo(first.path("id").asLong());
        mockMvc.perform(get("/api/posts/99999999/location")).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/posts/00000000-0000-0000-0000-000000000000/location"))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("a held message is not on a guest's page, is not located for them, and shifts nothing for the staff")
    void quarantineIsInvisibleToGuestsAndCountedForStaff() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        String author = register("permacuar");
        long threadId = createThread(author, "desahogo", "Hilo con cuarentena", "Mensaje inicial visible.");
        // The quarantine here comes from a word filter, not from the newcomer
        // rule (switched off under test): one held reply between two visible ones.
        postAs("/api/admin/word-filters", admin, "{\"pattern\":\"zarandajapermalink\",\"action\":\"QUARANTINE\"}")
                .andExpect(status().isCreated());
        postAs("/api/threads/" + threadId + "/posts", author, "{\"content\":\"Primera respuesta visible.\"}")
                .andExpect(status().isCreated());
        JsonNode held = jsonOf(postAs("/api/threads/" + threadId + "/posts", author,
                "{\"content\":\"Texto con zarandajapermalink dentro.\"}").andExpect(status().isCreated()));
        assertThat(held.path("quarantined").asBoolean()).isTrue();
        String heldKey = held.path("publicKey").asText();
        JsonNode after = jsonOf(postAs("/api/threads/" + threadId + "/posts", author,
                "{\"content\":\"Segunda respuesta visible.\"}").andExpect(status().isCreated()));
        String afterKey = after.path("publicKey").asText();

        // Guest: three messages, the held one absent, and nothing about it leaks.
        JsonNode guestPage = jsonOf(mockMvc.perform(get("/api/threads/" + threadId))).path("posts");
        assertThat(guestPage.path("totalElements").asInt()).isEqualTo(3);
        assertThat(keysOf(guestPage)).doesNotContain(heldKey);
        mockMvc.perform(get("/api/posts/" + heldKey + "/location")).andExpect(status().isNotFound());
        assertThat(jsonOf(mockMvc.perform(get("/api/posts/" + afterKey + "/location"))).path("position").asLong())
                .as("the guest's count skips the held message").isEqualTo(2);

        // Another member: same as the guest.
        String reader = register("permalector");
        assertThat(jsonOf(getAs("/api/threads/" + threadId, reader)).path("posts").path("totalElements").asInt())
                .isEqualTo(3);
        getAs("/api/posts/" + heldKey + "/location", reader).andExpect(status().isNotFound());

        // The author sees their own held message, in its place.
        assertThat(jsonOf(getAs("/api/posts/" + heldKey + "/location", author)).path("position").asLong())
                .isEqualTo(2);
        assertThat(jsonOf(getAs("/api/posts/" + afterKey + "/location", author)).path("position").asLong())
                .isEqualTo(3);

        // The staff sees everything, and the counts include the held message.
        JsonNode staffPage = jsonOf(getAs("/api/threads/" + threadId, admin)).path("posts");
        assertThat(staffPage.path("totalElements").asInt()).isEqualTo(4);
        JsonNode staffLocation = jsonOf(getAs("/api/posts/" + heldKey + "/location", admin));
        assertThat(staffLocation.path("position").asLong()).isEqualTo(2);
        assertThat(staffLocation.path("quarantined").asBoolean()).isTrue();
        assertThat(jsonOf(getAs("/api/posts/" + afterKey + "/location", admin)).path("position").asLong())
                .isEqualTo(3);
    }

    @Test
    @DisplayName("the feed does not name a thread whose first message is still held")
    void feedDoesNotQuoteAHeldOpening() throws Exception {
        String admin = login("admin", ADMIN_PASSWORD);
        postAs("/api/admin/word-filters", admin, "{\"pattern\":\"zarandajafeed\",\"action\":\"QUARANTINE\"}")
                .andExpect(status().isCreated());
        String author = register("permafeed");
        long threadId = createThread(author, "desahogo", "Hilo con apertura retenida",
                "Apertura con zarandajafeed dentro.");

        // While its opening waits, the thread does not exist for the public: not
        // its title, not its text. Once approved, the feed names it.
        String feed = mockMvc.perform(get("/api/feed/rss.xml")).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(feed).doesNotContain("Hilo con apertura retenida");
        assertThat(feed).doesNotContain("zarandajafeed");

        long postId = jsonOf(getAs("/api/threads/" + threadId, author)).path("posts").path("items").get(0)
                .path("id").asLong();
        postAs("/api/moderation/quarantine/" + postId + "/approve", admin, null).andExpect(status().isNoContent());
        assertThat(mockMvc.perform(get("/api/feed/rss.xml")).andReturn().getResponse().getContentAsString())
                .contains("Hilo con apertura retenida");
    }

    /** Public keys of the thread's messages in the order the pages serve them, for this viewer. */
    private List<String> keysInReadingOrder(long threadId, String token) throws Exception {
        List<String> keys = new ArrayList<>();
        int page = 0;
        int totalPages;
        do {
            JsonNode posts = jsonOf(getAs("/api/threads/" + threadId + "?page=" + page + "&size=" + PAGE, token))
                    .path("posts");
            keys.addAll(keysOf(posts));
            totalPages = posts.path("totalPages").asInt();
            page++;
        } while (page < totalPages);
        return keys;
    }

    private static List<String> keysOf(JsonNode posts) {
        List<String> keys = new ArrayList<>();
        for (JsonNode item : posts.path("items")) {
            keys.add(item.path("publicKey").asText());
        }
        return keys;
    }
}
