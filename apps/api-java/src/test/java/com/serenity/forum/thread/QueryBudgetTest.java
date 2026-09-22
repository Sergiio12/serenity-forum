package com.serenity.forum.thread;

import com.serenity.forum.support.BaseIntegrationTest;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The number of SQL statements the most visited pages cost must not grow
 * with the number of rows they show. Each budget below is the count measured
 * after the listings were batched; a regression to one query per message,
 * per author or per board fails here rather than in production.
 *
 * <p>Counted through the Hibernate statistics of the shared session factory:
 * prepared statements, so a page of fifteen messages whose authors are read
 * one by one shows as fifteen more.</p>
 */
class QueryBudgetTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @Test
    void aThreadPageCostsTheSameWhateverTheNumberOfMessages() throws Exception {
        String author = register("budgetauthor");
        long threadId = createThread(author, "desahogo", "Presupuesto de consultas del hilo",
                "Un hilo con muchos autores distintos para medir las consultas de su pagina.");
        for (int i = 0; i < 12; i++) {
            String replier = register("budgetreplier" + i);
            postAs("/api/threads/" + threadId + "/posts", replier,
                    "{\"content\":\"Respuesta numero " + i + " de un autor distinto del hilo.\"}")
                    .andExpect(status().isCreated());
        }

        String staffToken = login("EquipoSerenidad", DEMO_PASSWORD);
        long guest = statementsOf(() -> getAs("/api/threads/" + threadId + "?size=15", null)
                .andExpect(status().isOk()));
        long member = statementsOf(() -> getAs("/api/threads/" + threadId + "?size=15", author)
                .andExpect(status().isOk()));
        long staff = statementsOf(() -> getAs("/api/threads/" + threadId + "?size=15", staffToken)
                .andExpect(status().isOk()));

        // Thirteen messages by thirteen authors: the page and its count, its
        // reactions, the settings of its authors and the metadata of the
        // thread, once each (measured: 10). A member adds their own row, their
        // ignores, their watch and their bookmark (measured: 17). Before the
        // authors were batched the same page cost two more per author.
        assertThat(guest).as("guest reading a thread of 13 authors").isLessThanOrEqualTo(12);
        assertThat(member).as("member reading a thread of 13 authors").isLessThanOrEqualTo(20);
        assertThat(staff).as("staff reading a thread of 13 authors").isLessThanOrEqualTo(20);
    }

    @Test
    void theForumIndexCostsTheSameWhateverTheNumberOfBoards() throws Exception {
        String admin = login("admin", DEMO_PASSWORD);
        for (int i = 0; i < 4; i++) {
            postAs("/api/categories/bienestar/forums", admin,
                    "{\"name\":\"Tablero presupuesto " + i + "\",\"description\":\"Medida de consultas\"}")
                    .andExpect(status().isCreated());
        }
        String member = register("budgetindex");
        long guest = statementsOf(() -> getAs("/api/categories", null).andExpect(status().isOk()));
        long fresh = statementsOf(() -> getAs("/api/categories", member).andExpect(status().isOk()));
        postAs("/api/categories/desahogo/visit", member, null).andExpect(status().isOk());
        long visited = statementsOf(() -> getAs("/api/categories", member).andExpect(status().isOk()));

        // Groups, boards, totals, newest thread per board, their latest visible
        // messages and the site setting; a member adds their row and their
        // visits, and one "new threads" count per visited board with activity
        // since the visit (none right after visiting).
        // Measured: 6, 9 and 9; the index used to cost four per board.
        assertThat(guest).as("guest opening the forum index").isLessThanOrEqualTo(6);
        assertThat(fresh).as("member without visits opening the forum index").isLessThanOrEqualTo(9);
        assertThat(visited).as("member opening the index after visiting a board").isLessThanOrEqualTo(10);
    }

    @Test
    void listingsBatchTheirAuthorCards() throws Exception {
        for (int i = 0; i < 6; i++) {
            String poster = register("budgetlister" + i);
            createThread(poster, "ansiedad", "Hilo de presupuesto " + i,
                    "Contenido del hilo de presupuesto numero " + i + " para la lista.");
        }
        long board = statementsOf(() -> getAs("/api/categories/ansiedad/threads?size=20", null)
                .andExpect(status().isOk()));
        long feed = statementsOf(() -> getAs("/api/whats-new?size=20", null).andExpect(status().isOk()));
        long members = statementsOf(() -> getAs("/api/members?sort=newest&size=50", null)
                .andExpect(status().isOk()));

        // Measured: 9, 6 and 3, plus the count query of a page when the whole
        // suite has filled more rows than the page shows; each listing used
        // to add one settings query per author.
        assertThat(board).as("board listing of 6+ authors").isLessThanOrEqualTo(11);
        assertThat(feed).as("what's new feed of 20 messages").isLessThanOrEqualTo(7);
        assertThat(members).as("member directory page of 50").isLessThanOrEqualTo(4);
    }

    @Test
    void readingAThreadDoesNotRewriteItsRow() throws Exception {
        String author = register("budgetreader");
        long threadId = createThread(author, "desahogo", "Leer no es editar",
                "Una lectura nueva suma una vista sin volver a guardar el hilo.");
        Statistics statistics = statistics();
        statistics.clear();
        getAs("/api/threads/" + threadId, null).andExpect(status().isOk());
        // One atomic update of the counter, no entity flush: no audit revision.
        assertThat(statistics.getEntityUpdateCount()).as("entity updates on a first read").isZero();
        assertThat(statistics.getEntityInsertCount()).as("audit rows on a first read").isZero();
    }

    private long statementsOf(Request request) throws Exception {
        Statistics statistics = statistics();
        statistics.clear();
        request.run();
        return statistics.getPrepareStatementCount();
    }

    private Statistics statistics() {
        return entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
    }

    @FunctionalInterface
    private interface Request {
        void run() throws Exception;
    }
}
