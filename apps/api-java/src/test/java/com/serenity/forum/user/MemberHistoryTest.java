package com.serenity.forum.user;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The profile walks a member's whole history through two paged public reads (B-111). */
class MemberHistoryTest extends BaseIntegrationTest {

    @Test
    void threadsAndPostsOfAMemberComeInPagesNewestFirst() throws Exception {
        String author = registerNamed("historia");
        String token = login(author, "Serenidad123");
        long first = createThread(token, "ansiedad", "Primer hilo de la historia", "Contenido del primer hilo");
        long second = createThread(token, "ansiedad", "Segundo hilo de la historia", "Contenido del segundo hilo");
        long third = createThread(token, "desahogo", "Tercer hilo de la historia", "Contenido del tercer hilo");
        postAs("/api/threads/" + first + "/posts", token, "{\"content\":\"una respuesta propia al primero\"}")
                .andExpect(status().isCreated());

        var threads = jsonOf(getAs("/api/members/" + author + "/threads?size=2", null));
        assertThat(threads.path("totalElements").asLong()).isEqualTo(3);
        assertThat(threads.path("items")).hasSize(2);
        assertThat(threads.path("items").get(0).path("id").asLong()).isEqualTo(third);
        assertThat(threads.path("items").get(0).path("categoryName").asText()).isNotBlank();
        assertThat(threads.path("items").get(1).path("id").asLong()).isEqualTo(second);

        var lastPage = jsonOf(getAs("/api/members/" + author + "/threads?size=2&page=1", null));
        assertThat(lastPage.path("items")).hasSize(1);
        assertThat(lastPage.path("items").get(0).path("id").asLong()).isEqualTo(first);

        // Opening messages count as messages too: three openings and one reply.
        var posts = jsonOf(getAs("/api/members/" + author + "/posts?size=10", null));
        assertThat(posts.path("totalElements").asLong()).isEqualTo(4);
        assertThat(posts.path("items").get(0).path("threadId").asLong()).isEqualTo(first);
        assertThat(posts.path("items").get(0).path("excerpt").asText()).contains("respuesta propia");

        getAs("/api/members/nadie_con_este_nombre/threads", null).andExpect(status().isNotFound());
    }
}
