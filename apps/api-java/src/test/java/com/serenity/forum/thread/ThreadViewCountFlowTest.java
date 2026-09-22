package com.serenity.forum.thread;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The view counter measures readers, not requests: the same visitor reading
 * several pages, refreshing or polling for new replies counts once.
 */
class ThreadViewCountFlowTest extends BaseIntegrationTest {

    @Test
    void countsOneViewPerVisitorNotPerRequest() throws Exception {
        String author = register("viewauthor");
        long threadId = createThread(author, "ansiedad", "Cuantas veces me leen",
                "Un hilo para mirar el contador de vistas con calma.");

        // The author's own opening read (the redirect after creating) counts once.
        long afterAuthor = viewsOf(threadId, author);
        assertThat(viewsOf(threadId, author)).isEqualTo(afterAuthor);
        assertThat(viewsOf(threadId + "?page=1&size=5", author)).isEqualTo(afterAuthor);

        // A guest (one address in MockMvc) is a new reader: exactly +1, then flat.
        assertThat(viewsOf(threadId, null)).isEqualTo(afterAuthor + 1);
        assertThat(viewsOf(threadId, null)).isEqualTo(afterAuthor + 1);
        assertThat(viewsOf(threadId + "?page=0&size=1", null)).isEqualTo(afterAuthor + 1);

        // Another member is another reader.
        String reader = register("viewreader");
        assertThat(viewsOf(threadId, reader)).isEqualTo(afterAuthor + 2);
        assertThat(viewsOf(threadId, reader)).isEqualTo(afterAuthor + 2);

        // Moderation reads (rename returns the thread) do not count either.
        String staff = login("EquipoSerenidad", "Serenidad2026");
        putAs("/api/threads/" + threadId + "/rename", staff, "{\"title\":\"Cuantas veces me leen ahora\"}");
        assertThat(viewsOf(threadId, staff)).isEqualTo(afterAuthor + 3);
        putAs("/api/threads/" + threadId + "/rename", staff, "{\"title\":\"Cuantas veces me leen al final\"}");
        assertThat(viewsOf(threadId, staff)).isEqualTo(afterAuthor + 3);
    }

    private long viewsOf(Object threadRef, String token) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadRef, token)).path("viewCount").asLong();
    }
}
