package com.serenity.forum.moderation;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The console tabs served as one list (warnings, isolations, quarantine
 * queue) stop at {@link Pagination#STAFF_LIST_LIMIT} rows: they grow with
 * the life of the forum —or with a wave of fresh accounts, in the case of
 * the queue— and used to come back whole (S-109).
 */
class StaffListCapsTest extends BaseIntegrationTest {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private UserWarningRepository warningRepository;

    @Autowired
    private PostRepository postRepository;

    @Autowired
    private ForumThreadRepository threadRepository;

    @Test
    @DisplayName("the warnings tab shows the latest two hundred, newest first")
    void theWarningsTabShowsTheLatestTwoHundred() throws Exception {
        String admin = login("admin", "Serenidad2026");
        ForumUser issuer = userRepository.findByUsername("admin").orElseThrow();
        ForumUser member = userRepository.findByUsername(registerNamed("avisado")).orElseThrow();
        int extra = 5;
        List<UserWarning> inserted = new ArrayList<>();
        for (int i = 0; i < Pagination.STAFF_LIST_LIMIT + extra; i++) {
            UserWarning warning = new UserWarning();
            warning.setUser(member);
            warning.setIssuedBy(issuer);
            warning.setReason("Aviso de prueba " + i);
            warning.setPoints(1);
            inserted.add(warningRepository.save(warning));
        }
        try {
            JsonNode page = jsonOf(getAs("/api/moderation/warnings", admin));

            assertThat(page.size()).isEqualTo(Pagination.STAFF_LIST_LIMIT);
            assertThat(page.get(0).path("reason").asText())
                    .isEqualTo("Aviso de prueba " + (Pagination.STAFF_LIST_LIMIT + extra - 1));
        } finally {
            // The shared database goes back to how the other flows expect it.
            warningRepository.deleteAll(inserted);
        }
    }

    @Test
    @DisplayName("the quarantine queue serves the oldest two hundred held messages")
    void theQuarantineQueueServesTheOldestTwoHundred() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String veteran = login("piano_y_lluvia", "Serenidad2026");
        long threadId = createThread(veteran, "desahogo", "Hilo con una oleada retenida",
                "Mensaje inicial de una cuenta con historial.");
        ForumThread thread = threadRepository.findById(threadId).orElseThrow();
        ForumUser newcomer = userRepository.findByUsername(registerNamed("oleada")).orElseThrow();
        List<Post> inserted = new ArrayList<>();
        for (int i = 0; i < Pagination.STAFF_LIST_LIMIT + 3; i++) {
            Post held = new Post();
            held.setThread(thread);
            held.setAuthor(newcomer);
            held.setContent("Mensaje retenido numero " + i + " de la oleada.");
            held.setQuarantined(true);
            inserted.add(postRepository.save(held));
        }
        try {
            JsonNode queue = jsonOf(getAs("/api/moderation/quarantine", admin));

            assertThat(queue.size()).isEqualTo(Pagination.STAFF_LIST_LIMIT);
            List<String> contents = new ArrayList<>();
            queue.forEach(item -> contents.add(item.path("content").asText()));
            assertThat(contents).contains("Mensaje retenido numero 0 de la oleada.")
                    .doesNotContain("Mensaje retenido numero " + (Pagination.STAFF_LIST_LIMIT + 2)
                            + " de la oleada.");
        } finally {
            postRepository.deleteAll(inserted);
        }
    }
}
