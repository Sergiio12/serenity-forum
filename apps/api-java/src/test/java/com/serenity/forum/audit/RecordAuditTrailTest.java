package com.serenity.forum.audit;

import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The trail every row carries since V27 (ADR 0006): who wrote it and when. The
 * columns are not decoration —they answer the three questions the board could not
 * answer before: who created this, who last touched it, and is it still there—.
 *
 * <p>Reading the entities directly is the point of these tests: the stamps are
 * written by the persistence callbacks, so what has to be checked is the row, not
 * a DTO. The administration endpoints that expose them come with the audit
 * sections.</p>
 */
class RecordAuditTrailTest extends BaseIntegrationTest {

    @Autowired
    private PostRepository posts;

    @Autowired
    private ForumThreadRepository threads;

    @Autowired
    private UserRepository users;

    @Test
    void creatingContentStampsWhoDidItAndWhen() throws Exception {
        String author = registerNamed("auditcreate");
        String token = login(author, "Serenidad123");
        Long authorId = users.findByUsername(author).orElseThrow().getId();

        long threadId = createThread(token, "desahogo", "Hilo con pista de auditoría",
                "Mensaje inicial del hilo auditado.");
        long postId = firstPostId(threadId);

        ForumThread thread = threads.findById(threadId).orElseThrow();
        assertThat(thread.getCreatedBy()).isEqualTo(authorId);
        assertThat(thread.getCreatedAt()).isNotNull();

        Post opening = posts.findById(postId).orElseThrow();
        assertThat(opening.getCreatedBy()).isEqualTo(authorId);
        assertThat(opening.getCreatedAt()).isNotNull();
        // The thread is written again in the same transaction that opens it (its
        // last message and its reply count), so it is the message —born and left
        // alone— the one that shows that being created is not being modified.
        assertThat(opening.getUpdatedAt()).as("nacer no es modificarse").isNull();
        assertThat(opening.isDeleted()).isFalse();
        assertThat(opening.getDeletedAt()).isNull();
        assertThat(opening.getDeletedBy()).isNull();
    }

    @Test
    void editingContentStampsTheLastWriterWithoutMovingTheCreation() throws Exception {
        String author = registerNamed("auditedit");
        String token = login(author, "Serenidad123");
        Long authorId = users.findByUsername(author).orElseThrow().getId();
        long threadId = createThread(token, "desahogo", "Hilo cuyo mensaje se edita",
                "Redacción original del mensaje.");
        long postId = firstPostId(threadId);
        Instant opening = posts.findById(postId).orElseThrow().getCreatedAt();

        putAs("/api/posts/" + postId, token,
                "{\"content\":\"Redacción corregida del mensaje\",\"reason\":\"Corregidas las palabras\"}")
                .andExpect(status().isOk());

        Post edited = posts.findById(postId).orElseThrow();
        assertThat(edited.getUpdatedAt()).as("la modificación queda sellada").isNotNull();
        assertThat(edited.getUpdatedBy()).isEqualTo(authorId);
        assertThat(edited.getCreatedAt()).as("la fecha de alta no se mueve").isEqualTo(opening);
        assertThat(edited.getCreatedBy()).as("el autor de alta tampoco").isEqualTo(authorId);
    }

    @Test
    void systemWritesCarryNoAuthorAndKeepTheDateTheyWereGiven() throws Exception {
        // The demonstration seed writes outside any request: there is no member
        // behind it, so the actor stays null rather than being invented. And the
        // date it sets on purpose —accounts staggered days back so the board does
        // not look born this morning— survives instead of being overwritten with
        // the instant of the boot.
        ForumUser seeded = users.findByUsername("nube_tinta").orElseThrow();

        assertThat(seeded.getCreatedBy()).as("escritura del sistema, sin autor").isNull();
        assertThat(seeded.getCreatedAt()).isBefore(Instant.now().minus(1, ChronoUnit.DAYS));
        assertThat(seeded.isDeleted()).isFalse();
        // `updated_by` deliberately not asserted here: any test that logs in with a
        // demonstration account stamps its last visit, and the trail records who
        // caused that write. That is the trail working, not a leak.
    }

    private long firstPostId(long threadId) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").get(0)
                .path("id").asLong();
    }
}
