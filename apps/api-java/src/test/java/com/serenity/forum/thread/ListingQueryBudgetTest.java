package com.serenity.forum.thread;

import com.serenity.forum.support.BaseIntegrationTest;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Companion of {@link QueryBudgetTest} for the listings that were measured
 * later —inbox, bell, calendar, resources, safety queue, warnings, tag pages,
 * followers and the RSS feed. Each used to cost one or more reads per row
 * (the member card of each author, the preview of each conversation, the
 * opener of each feed item); every budget below is the count measured after
 * they were batched, pinned so a regression fails here.
 */
class ListingQueryBudgetTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final int ROWS = 9;

    @Autowired
    private EntityManagerFactory entityManagerFactory;

    @Test
    void theInboxCostsTheSameWhateverItsConversations() throws Exception {
        String reader = registerNamed("budgetinbox");
        String readerToken = login(reader, "Serenidad123");
        long firstConversation = 0;
        for (int i = 0; i < ROWS; i++) {
            String other = login(registerNamed("budgetinboxpal" + i), "Serenidad123");
            long conversationId = jsonOf(postAs("/api/conversations", other,
                    "{\"title\":\"Charla " + i + "\",\"recipients\":[\"" + reader + "\"],"
                            + "\"message\":\"Te escribo para medir la bandeja, numero " + i + ".\"}"))
                    .path("id").asLong();
            if (firstConversation == 0) {
                firstConversation = conversationId;
            }
            postAs("/api/conversations/" + firstConversation + "/messages", readerToken,
                    "{\"body\":\"Respuesta " + i + " en la primera conversacion.\"}")
                    .andExpect(status().is2xxSuccessful());
        }
        long detailId = firstConversation;

        long inbox = statementsOf(() -> getAs("/api/conversations?size=50", readerToken)
                .andExpect(status().isOk()));
        long detail = statementsOf(() -> getAs("/api/conversations/" + detailId, readerToken)
                .andExpect(status().isOk()));

        // Nine conversations: the reader, the page and its count, the recipients
        // of all of them, the newest message of each, the unread counts and the
        // cards' settings, once each (measured: 8; it was 88 while every row
        // read its recipients, its preview, its unread count and each card).
        assertThat(inbox).as("inbox of nine conversations").isLessThanOrEqualTo(8);
        // A conversation of ten messages by two members: the membership, the
        // conversation, the window with its authors, the recipients and the
        // settings of everyone, once each (measured: 8; it was 23).
        assertThat(detail).as("conversation of ten messages").isLessThanOrEqualTo(8);
    }

    @Test
    void theBellCostsTheSameWhateverItsNotifications() throws Exception {
        String author = registerNamed("budgetbell");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThread(authorToken, "desahogo", "Presupuesto de la campana",
                "Un hilo cuyas respuestas, menciones y mensajes llenan la campana del autor.");
        for (int i = 0; i < ROWS; i++) {
            String other = login(registerNamed("budgetbellpal" + i), "Serenidad123");
            postAs("/api/threads/" + threadId + "/posts", other,
                    "{\"content\":\"Respuesta " + i + " con mencion a @" + author + " dentro.\"}")
                    .andExpect(status().isCreated());
            postAs("/api/members/" + author + "/follow", other, null).andExpect(status().isCreated());
            postAs("/api/conversations", other, "{\"title\":\"Aviso " + i + "\",\"recipients\":[\"" + author
                    + "\"],\"message\":\"Un mensaje privado para la campana.\"}").andExpect(status().isCreated());
        }

        long all = statementsOf(() -> getAs("/api/notifications?size=50", authorToken)
                .andExpect(status().isOk()));
        long unread = statementsOf(() -> getAs("/api/notifications?size=50&unread=true", authorToken)
                .andExpect(status().isOk()));

        // Thirty-six notifications of four kinds by nine actors: the reader, the
        // page with its actors and its count, then the threads, the messages and
        // the conversations they link to, one read per kind (measured: 7; it
        // was 45 while each row resolved its own links).
        assertThat(all).as("bell of 36 notifications").isLessThanOrEqualTo(7);
        assertThat(unread).as("unread bell of 36 notifications").isLessThanOrEqualTo(7);
    }

    @Test
    void theCalendarAndTheResourcesCostTheSameWhateverTheirRows() throws Exception {
        String staff = login("EquipoSerenidad", DEMO_PASSWORD);
        String admin = login("admin", DEMO_PASSWORD);
        Instant start = Instant.now().plusSeconds(3600);
        for (int i = 0; i < ROWS; i++) {
            String publisher = i % 2 == 0 ? staff : admin;
            postAs("/api/events", publisher, "{\"title\":\"Evento " + i + "\",\"description\":\"Encuentro.\","
                    + "\"startsAt\":\"" + start.plusSeconds(600L * i) + "\"}").andExpect(status().isCreated());
            postAs("/api/categories/guias/resources", publisher, "{\"title\":\"Recurso " + i
                    + "\",\"summary\":\"Resumen del recurso.\",\"body\":\"Cuerpo del recurso.\"}")
                    .andExpect(status().isCreated());
        }

        long events = statementsOf(() -> getAs("/api/events?size=50", null).andExpect(status().isOk()));
        long resources = statementsOf(() -> getAs("/api/categories/guias/resources?size=50", null)
                .andExpect(status().isOk()));

        // The page with its organizers or authors, its count, and the settings
        // of those members once (measured: 4 each; it was one more per row
        // while every card read its own settings).
        assertThat(events).as("calendar month of nine events").isLessThanOrEqualTo(4);
        assertThat(resources).as("board of nine resources").isLessThanOrEqualTo(4);
    }

    @Test
    void theSafetyQueueAndTheWarningsCostTheSameWhateverTheirRows() throws Exception {
        String staff = login("EquipoSerenidad", DEMO_PASSWORD);
        String opener = login(registerNamed("budgetqueue"), "Serenidad123");
        long threadId = createThread(opener, "desahogo", "Presupuesto de la cola de apoyo",
                "Un hilo donde varios miembros escriben algo que la criba reconoce.");
        for (int i = 0; i < ROWS; i++) {
            String name = registerNamed("budgetqueuepal" + i);
            String other = login(name, "Serenidad123");
            postAs("/api/threads/" + threadId + "/posts", other,
                    "{\"content\":\"A veces pienso en quitarme la vida. Numero " + i + ".\"}")
                    .andExpect(status().isCreated());
            postAs("/api/moderation/users/" + name + "/warn", staff, "{\"reason\":\"Aviso de presupuesto.\"}")
                    .andExpect(status().isOk());
        }

        long queue = statementsOf(() -> getAs("/api/moderation/safety?status=open&size=50", staff)
                .andExpect(status().isOk()));
        long warnings = statementsOf(() -> getAs("/api/moderation/warnings", staff).andExpect(status().isOk()));

        // Nine signals by nine members: the reviewer and their permission, the
        // page with its members and its count, the messages pointed at and the
        // settings of the members once (measured: 7; it was 18).
        assertThat(queue).as("safety queue of nine signals").isLessThanOrEqualTo(7);
        // Nine warnings: the reviewer and their permission, then the list with
        // both members of each row in one read (measured: 5; it was 18).
        assertThat(warnings).as("nine warnings").isLessThanOrEqualTo(5);
    }

    @Test
    void tagPagesFollowersAndTheFeedCostTheSameWhateverTheirRows() throws Exception {
        String followed = registerNamed("budgetfollowed");
        for (int i = 0; i < ROWS; i++) {
            String other = login(registerNamed("budgettagger" + i), "Serenidad123");
            long threadId = createThread(other, "ansiedad", "Hilo etiquetado " + i,
                    "Un hilo con etiqueta para medir la pagina de la etiqueta, numero " + i + ".");
            putAs("/api/threads/" + threadId + "/tags", other, "{\"tags\":[\"presupuesto\"]}")
                    .andExpect(status().isOk());
            postAs("/api/members/" + followed + "/follow", other, null).andExpect(status().isCreated());
        }

        long tagged = statementsOf(() -> getAs("/api/tags/presupuesto/threads?size=50", null)
                .andExpect(status().isOk()));
        long followers = statementsOf(() -> getAs("/api/members/" + followed + "/followers", null)
                .andExpect(status().isOk()));
        long feed = statementsOf(() -> getAs("/api/feed/rss.xml", null).andExpect(status().isOk()));

        // Nine tagged threads: the tag, the page with its threads and authors,
        // its count, the latest replies, the tags and the authors' settings
        // (measured: 7; it was 19 while each link loaded its thread).
        // +1 since 2.139.0: the batched preview of the opening message of each thread.
        assertThat(tagged).as("tag page of nine threads").isLessThanOrEqualTo(8);
        // Nine followers: the member, the page of follows with their followers,
        // its count and the settings of all of them once (measured: 5; it was 27).
        assertThat(followers).as("nine followers").isLessThanOrEqualTo(5);
        // Twenty feed items: the threads with authors and boards, their opening
        // messages, and the site name (measured: 3; it was 48).
        assertThat(feed).as("RSS feed of twenty threads").isLessThanOrEqualTo(3);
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
