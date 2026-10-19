package com.serenity.forum.thread;

import com.serenity.forum.support.BaseIntegrationTest;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Third companion of {@link QueryBudgetTest} (B-59): the home widgets and
 * the small public listings that had no statement budget yet —the ranking,
 * the highlights of the month, the birthdays and the tag cloud. None of
 * them regressed; each number below is what was measured with nine rows,
 * pinned so a per-row read introduced later fails here instead of in
 * production.
 */
class WidgetQueryBudgetTest extends BaseIntegrationTest {

    private static final int ROWS = 9;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @Test
    void theRankingTheHighlightsAndTheBirthdaysCostTheSameWhateverTheirRows() throws Exception {
        LocalDate soon = LocalDate.now().plusDays(2).minusYears(30);
        for (int i = 0; i < ROWS; i++) {
            String token = login(registerNamed("widgetbudget" + i), "Serenidad123");
            long threadId = createThread(token, "bienestar", "Hilo para los widgets " + i,
                    "Un hilo cuyas respuestas alimentan la clasificacion y los destacados, numero " + i + ".");
            postAs("/api/threads/" + threadId + "/posts", token,
                    "{\"content\":\"Una respuesta mas para sumar puntos al autor, numero " + i + ".\"}")
                    .andExpect(status().isCreated());
            putAs("/api/members/me", token, "{\"bio\":null,\"location\":null,\"signature\":null,\"birthDate\":\""
                    + soon + "\"}").andExpect(status().isOk());
        }
        String viewer = login(registerNamed("widgetviewer"), "Serenidad123");

        long ranking = statementsOf(() -> getAs("/api/members?page=0&size=50&sort=points", null)
                .andExpect(status().isOk()));
        long highlights = statementsOf(() -> getAs("/api/members/highlights?limit=9", null)
                .andExpect(status().isOk()));
        long birthdays = statementsOf(() -> getAs("/api/members/birthdays?windowDays=7", viewer)
                .andExpect(status().isOk()));
        long tags = statementsOf(() -> getAs("/api/tags", null).andExpect(status().isOk()));

        // Fifty members by points: the page, its count (only once the forum
        // has more than a page of members) and the settings of everyone once
        // (measured: 4 inside the full suite, 3 alone).
        assertThat(ranking).as("ranking of fifty members").isLessThanOrEqualTo(4);
        // Nine highlights: the month's threads and messages grouped by author,
        // the members, their settings and the forum (measured: 5).
        assertThat(highlights).as("nine highlights of the month").isLessThanOrEqualTo(5);
        // Nine birthdays plus the demo member, behind a session: the viewer of
        // the token, the members with a visible birth date and the settings of
        // those inside the window, once (measured: 4; it was 14 while each
        // card read the settings of its member).
        assertThat(birthdays).as("nine upcoming birthdays").isLessThanOrEqualTo(4);
        // The cloud: the tags with their counts (measured: 2).
        assertThat(tags).as("tag cloud").isLessThanOrEqualTo(2);
    }

    private long statementsOf(Request request) throws Exception {
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.clear();
        request.run();
        return statistics.getPrepareStatementCount();
    }

    @FunctionalInterface
    private interface Request {
        void run() throws Exception;
    }
}
