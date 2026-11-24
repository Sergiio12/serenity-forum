package com.serenity.forum.tag;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Watched tags: the watch endpoints, the watch list and the bell ring when a
 * new thread wears a watched tag.
 */
class TagWatchFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Autowired
    private TagRepository tags;
    @Autowired
    private TagWatchRepository tagWatches;
    @Autowired
    private UserRepository users;

    @Test
    void aMemberWatchesAHundredTagsAtMostAndLeavingOneMakesRoom() throws Exception {
        String member = registerNamed("coleccion");
        String token = login(member, "Serenidad123");
        ForumUser user = users.findByUsernameIgnoreCase(member).orElseThrow();
        String suffix = Long.toString(System.nanoTime() % 1_000_000, 36);
        for (int i = 0; i < TagWatchService.MAX_WATCHED_TAGS; i++) {
            Tag tag = new Tag();
            tag.setSlug("vigilada-" + suffix + "-" + i);
            tag.setTitle("Vigilada " + suffix + " " + i);
            TagWatch watch = new TagWatch();
            watch.setTag(tags.save(tag));
            watch.setUser(user);
            tagWatches.save(watch);
        }
        Tag extra = new Tag();
        extra.setSlug("una-mas-" + suffix);
        extra.setTitle("Una más " + suffix);
        tags.save(extra);

        postAs("/api/tags/" + extra.getSlug() + "/watch", token, null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("el máximo")));
        // Watching one already watched stays idempotent, over the ceiling or not.
        postAs("/api/tags/vigilada-" + suffix + "-0/watch", token, null).andExpect(status().isOk());

        deleteAs("/api/tags/vigilada-" + suffix + "-0/watch", token).andExpect(status().isOk());
        postAs("/api/tags/" + extra.getSlug() + "/watch", token, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(true));
    }

    @Test
    void watchingATagRingsTheBellForNewThreadsWearingIt() throws Exception {
        String author = registerNamed("tagauthor");
        String authorToken = login(author, PASSWORD);
        String watcher = registerNamed("tagwatcher");
        String watcherToken = login(watcher, PASSWORD);

        // The tag exists once a thread wears it.
        String tag = "vigilada-" + System.nanoTime() % 100000;
        postAs("/api/categories/ansiedad/threads", authorToken,
                "{\"title\":\"Primer hilo con la etiqueta\",\"content\":\"Contenido del primer hilo etiquetado\","
                        + "\"tags\":[\"" + tag + "\"]}").andExpect(status().isCreated());

        // Anonymous visitors see the count; only members may watch.
        getAs("/api/tags/" + tag + "/watch", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(false))
                .andExpect(jsonPath("$.watchers").value(0));
        postAs("/api/tags/" + tag + "/watch", null, "").andExpect(status().isUnauthorized());
        getAs("/api/tags/watched", null).andExpect(status().isUnauthorized());
        postAs("/api/tags/no-existe-" + tag + "/watch", watcherToken, "").andExpect(status().isNotFound());

        postAs("/api/tags/" + tag + "/watch", watcherToken, "").andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(true))
                .andExpect(jsonPath("$.watchers").value(1));
        // Idempotent: watching twice is still one watcher.
        postAs("/api/tags/" + tag + "/watch", watcherToken, "").andExpect(status().isOk())
                .andExpect(jsonPath("$.watchers").value(1));
        getAs("/api/tags/watched", watcherToken).andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.slug == '" + tag + "')]").exists());

        // A new thread wearing the tag rings the watcher's bell once, even if
        // it also wears a second watched tag; the author is not notified.
        String otherTag = tag + "-b";
        putAs("/api/threads/" + firstThreadId(tag) + "/tags", authorToken,
                "{\"tags\":[\"" + tag + "\",\"" + otherTag + "\"]}").andExpect(status().isOk());
        postAs("/api/tags/" + otherTag + "/watch", watcherToken, "").andExpect(status().isOk());

        long before = countTagNotifications(watcherToken);
        JsonNode created = jsonOf(postAs("/api/categories/ansiedad/threads", authorToken,
                "{\"title\":\"Segundo hilo con la etiqueta vigilada\",\"content\":\"Contenido del segundo hilo,\","
                        + "\"tags\":[\"" + tag + "\",\"" + otherTag + "\"]}").andExpect(status().isCreated()));
        long threadId = created.path("id").asLong();

        JsonNode notifications = jsonOf(getAs("/api/notifications", watcherToken));
        JsonNode ring = notifications.path("items").get(0);
        assertThat(ring.path("type").asText()).isEqualTo("TAG_THREAD");
        assertThat(ring.path("threadId").asLong()).isEqualTo(threadId);
        assertThat(ring.path("message").asText())
                .isEqualTo(author + " abrió «Segundo hilo con la etiqueta vigilada» con la etiqueta «" + tag + "».");
        assertThat(countTagNotifications(watcherToken)).isEqualTo(before + 1);
        assertThat(countTagNotifications(authorToken)).isZero();

        // Adding a watched tag to an existing thread counts as well.
        long retagged = createThread(authorToken, "ansiedad", "Hilo etiquetado después",
                "Contenido del hilo que se etiqueta después");
        putAs("/api/threads/" + retagged + "/tags", authorToken, "{\"tags\":[\"" + tag + "\"]}")
                .andExpect(status().isOk());
        assertThat(countTagNotifications(watcherToken)).isEqualTo(before + 2);

        // Unwatching stops the rings and empties the list.
        deleteAs("/api/tags/" + tag + "/watch", watcherToken).andExpect(status().isOk())
                .andExpect(jsonPath("$.watching").value(false))
                .andExpect(jsonPath("$.watchers").value(0));
        deleteAs("/api/tags/" + otherTag + "/watch", watcherToken).andExpect(status().isOk());
        getAs("/api/tags/watched", watcherToken).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        createThreadWithTag(authorToken, tag);
        assertThat(countTagNotifications(watcherToken)).isEqualTo(before + 2);
    }

    private long firstThreadId(String tag) throws Exception {
        return jsonOf(getAs("/api/tags/" + tag + "/threads", null)).path("items").get(0).path("id").asLong();
    }

    private void createThreadWithTag(String token, String tag) throws Exception {
        postAs("/api/categories/ansiedad/threads", token,
                "{\"title\":\"Hilo tras dejar de vigilar\",\"content\":\"Contenido del hilo tras dejar de vigilar\","
                        + "\"tags\":[\"" + tag + "\"]}").andExpect(status().isCreated());
    }

    private long countTagNotifications(String token) throws Exception {
        JsonNode items = jsonOf(getAs("/api/notifications?size=50", token)).path("items");
        long count = 0;
        for (JsonNode item : items) {
            if ("TAG_THREAD".equals(item.path("type").asText())) {
                count++;
            }
        }
        return count;
    }
}
