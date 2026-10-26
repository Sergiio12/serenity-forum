package com.serenity.forum.thread;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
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
        List<String> repliers = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            String replier = register("budgetreplier" + i);
            repliers.add(replier);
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
        // thread, once each (measured: 10). A member adds their own row —read
        // once and handed to every section—, their ignores, their watch and
        // their bookmark (measured: 15; it was 17 while the page, the watch
        // and the bookmark each looked the reader up again). Before the
        // authors were batched the same page cost two more per author.
        assertThat(guest).as("guest reading a thread of 13 authors").isLessThanOrEqualTo(12);
        assertThat(member).as("member reading a thread of 13 authors").isLessThanOrEqualTo(17);
        assertThat(staff).as("staff reading a thread of 13 authors").isLessThanOrEqualTo(17);

        // The thread map aggregates in the database: the thread, the counts
        // by author, the cards of the six busiest with their settings, the
        // reactions total and the most reacted messages, whatever the length
        // (measured: 7; a member adds their own row and its lookups: 9).
        long mapGuest = statementsOf(() -> getAs("/api/threads/" + threadId + "/summary", null)
                .andExpect(status().isOk()));
        long mapMember = statementsOf(() -> getAs("/api/threads/" + threadId + "/summary", author)
                .andExpect(status().isOk()));
        assertThat(mapGuest).as("guest opening the map of a thread of 13 authors").isLessThanOrEqualTo(8);
        assertThat(mapMember).as("member opening the map of a thread of 13 authors").isLessThanOrEqualTo(10);

        // «Who reacted» on a message every replier reacted to: the message with
        // its thread and author, the reactions with their members in one fetch,
        // the settings of those members and the total, whatever the number of
        // reactors (measured: 5; a member adds their own row and its lookups: 7).
        JsonNode page = jsonOf(getAs("/api/threads/" + threadId + "?size=1", null));
        long firstPostId = page.path("posts").path("items").get(0).path("id").asLong();
        for (int i = 0; i < repliers.size(); i++) {
            postAs("/api/posts/" + firstPostId + "/react", repliers.get(i),
                    "{\"type\":\"" + (i % 2 == 0 ? "LIKE" : "LOVE") + "\"}").andExpect(status().isOk());
        }
        long reactorsGuest = statementsOf(() -> getAs("/api/posts/" + firstPostId + "/reactions", null)
                .andExpect(status().isOk()));
        long reactorsMember = statementsOf(() -> getAs("/api/posts/" + firstPostId + "/reactions", author)
                .andExpect(status().isOk()));
        assertThat(reactorsGuest).as("guest listing 12 reactors").isLessThanOrEqualTo(6);
        assertThat(reactorsMember).as("member listing 12 reactors").isLessThanOrEqualTo(8);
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
    void aMemberProfileCostsTheSameWhateverItsActivity() throws Exception {
        String username = registerNamed("budgetprofile");
        String member = login(username, "Serenidad123");
        String viewer = register("budgetvisitor");
        for (int i = 0; i < 5; i++) {
            long threadId = createThread(member, i % 2 == 0 ? "desahogo" : "ansiedad", "Hilo del perfil " + i,
                    "Un hilo mas de un perfil con actividad repartida entre dos foros.");
            postAs("/api/threads/" + threadId + "/posts", member,
                    "{\"content\":\"Y una respuesta en el mismo hilo, para la lista de mensajes.\"}")
                    .andExpect(status().isCreated());
        }
        postAs("/api/members/" + username + "/wall", viewer,
                "{\"body\":\"Un mensaje en el muro, que el perfil muestra como estado.\"}")
                .andExpect(status().isCreated());

        long guest = statementsOf(() -> getAs("/api/members/" + username, null).andExpect(status().isOk()));
        long visitor = statementsOf(() -> getAs("/api/members/" + username, viewer).andExpect(status().isOk()));
        long own = statementsOf(() -> getAs("/api/members/" + username, member).andExpect(status().isOk()));

        // The member's row, trophies with their definitions, the five latest
        // threads with their boards and the five latest messages with their
        // threads (one statement each, fetched with the rows), the status, the
        // two follow counts, the thread count and the settings (measured: 10-11). A visitor adds
        // their own row, the ignore check and the two follow directions
        // (measured: 17); the member reading themselves adds the warning tally
        // instead. Before the associations were fetched with the rows the same
        // page cost one statement per distinct board, thread and trophy
        // definition, plus a username lookup per social question (19 and 30).
        assertThat(guest).as("guest reading a profile with 5 threads and 5 posts").isLessThanOrEqualTo(12);
        assertThat(visitor).as("member reading another member's profile").isLessThanOrEqualTo(18);
        assertThat(own).as("member reading their own profile").isLessThanOrEqualTo(14);
    }

    @Test
    void aProfileWallCostsTheSameWhateverItsConversation() throws Exception {
        String owner = registerNamed("wallowner");
        String ownerToken = login(owner, "Serenidad123");
        String[] visitors = new String[4];
        for (int i = 0; i < visitors.length; i++) {
            visitors[i] = register("wallguest" + i);
        }
        // Six posts by different members, each commented and liked by others.
        for (int i = 0; i < 6; i++) {
            String author = visitors[i % visitors.length];
            long postId = jsonOf(postAs("/api/members/" + owner + "/wall", author,
                    "{\"body\":\"Mensaje numero " + i + " en el muro del presupuesto.\"}")
                    .andExpect(status().isCreated())).path("id").asLong();
            for (int j = 0; j < 2; j++) {
                String commenter = visitors[(i + j + 1) % visitors.length];
                long commentId = jsonOf(postAs("/api/profile-posts/" + postId + "/comments", commenter,
                        "{\"body\":\"Comentario " + j + " del mensaje " + i + ".\"}")
                        .andExpect(status().isCreated())).path("comments").get(j).path("id").asLong();
                postAs("/api/profile-posts/comments/" + commentId + "/like", ownerToken, "{}")
                        .andExpect(status().isOk());
            }
            postAs("/api/profile-posts/" + postId + "/like", ownerToken, "{}").andExpect(status().isOk());
            postAs("/api/profile-posts/" + postId + "/like", visitors[(i + 2) % visitors.length], "{}")
                    .andExpect(status().isOk());
        }

        long guest = statementsOf(() -> getAs("/api/members/" + owner + "/wall?size=10", null)
                .andExpect(status().isOk()));
        long visitor = statementsOf(() -> getAs("/api/members/" + owner + "/wall?size=10", visitors[0])
                .andExpect(status().isOk()));

        // The owner's row, the page with its authors, the comments of the page
        // with theirs, the likes of its posts, the likes of its comments and
        // the settings of every card (measured: 7, plus the count of the page
        // once a wall outgrows it); a visitor adds their own row (measured: 8).
        // Before the wall was rendered per page, six posts with twelve
        // comments cost one statement per post for its comments, its likers,
        // its author and their settings, and the same again per comment: 49
        // for this very page, and growing with every message.
        assertThat(guest).as("guest reading a wall of 6 posts and 12 comments").isLessThanOrEqualTo(9);
        assertThat(visitor).as("member reading a wall of 6 posts and 12 comments").isLessThanOrEqualTo(10);
    }

    @Test
    void aThreadWithAPollCostsTheSameWhateverItsOptions() throws Exception {
        String author = register("budgetpollster");
        String body = "{\"title\":\"Presupuesto de una encuesta\",\"content\":\"Un hilo con encuesta de "
                + "ocho opciones para medir las consultas de su lectura.\",\"poll\":{\"question\":\"¿Cuál?\","
                + "\"options\":[\"Uno\",\"Dos\",\"Tres\",\"Cuatro\",\"Cinco\",\"Seis\",\"Siete\",\"Ocho\"]}}";
        var created = jsonOf(postAs("/api/categories/off-topic/threads", author, body)
                .andExpect(status().isCreated()));
        long threadId = created.path("id").asLong();
        long optionId = created.path("poll").path("options").get(0).path("id").asLong();
        String voter = register("budgetpollvoter");
        postAs("/api/threads/" + threadId + "/poll/vote", voter, "{\"optionId\":" + optionId + "}")
                .andExpect(status().isOk());

        long guest = statementsOf(() -> getAs("/api/threads/" + threadId, null).andExpect(status().isOk()));
        long member = statementsOf(() -> getAs("/api/threads/" + threadId, voter).andExpect(status().isOk()));

        // The poll adds its row and one grouped tally of its votes; a member
        // adds their own vote: two or three statements whatever the number of
        // options (measured: 12 and 18). It used to count each option apart,
        // count the whole poll again and look the reader up once more: 20 and
        // 29 with eight options, one more per option added.
        assertThat(guest).as("guest reading a thread with an eight-option poll").isLessThanOrEqualTo(14);
        assertThat(member).as("member reading a thread with an eight-option poll").isLessThanOrEqualTo(20);
    }

    @Test
    void aSearchCostsTheSameWhateverItsMatches() throws Exception {
        String author = register("budgetsearcher");
        for (int i = 0; i < 6; i++) {
            long threadId = createThread(author, "desahogo", "Presupuesto buscable " + i,
                    "Contenido presupuesto buscable numero " + i + " para medir la busqueda.");
            postAs("/api/threads/" + threadId + "/posts", author,
                    "{\"content\":\"Respuesta presupuesto buscable " + i + " del mismo autor.\"}")
                    .andExpect(status().isCreated());
        }
        // The query goes as a parameter: a «%20» inside the path template is
        // encoded again by MockMvc, and this budget used to measure a search
        // that matched nothing.
        long guest = statementsOf(() -> search("presupuesto buscable", null, "")
                .andExpect(status().isOk()).andExpect(jsonPath("$.threads.totalElements").value(6)));
        long member = statementsOf(() -> search("presupuesto buscable", author, "")
                .andExpect(status().isOk()));

        // Per section one index read (page and total in one statement) and
        // one load by id, then the batched metadata: tags, latest message and
        // author cards (two reads) for the threads; reactions and author
        // settings for the messages; the member page. Measured 11 for 3 and
        // for 9 matches. A member adds their own row, their ignores and their
        // own reactions (measured: 15).
        // +1 since 2.139.0: the batched preview of the opening message of each thread hit.
        assertThat(guest).as("guest searching a keyword").isLessThanOrEqualTo(12);
        assertThat(member).as("member searching a keyword").isLessThanOrEqualTo(16);

        // The filters travel inside the same two index reads; a forum filter
        // adds the forum lookup and skips the member section (measured: 15).
        long filtered = statementsOf(() -> search("presupuesto buscable", author,
                "?category=desahogo&since=week&order=replies").andExpect(status().isOk()));
        assertThat(filtered).as("member searching with filters").isLessThanOrEqualTo(16);
    }

    @Test
    void bookmarksAndWatchedListsCostTheSameWhateverTheirLength() throws Exception {
        String reader = register("budgetsaver");
        for (int i = 0; i < 6; i++) {
            String author = register("budgetsaved" + i);
            long threadId = createThread(author, "desahogo", "Hilo guardado numero " + i,
                    "Un hilo de un autor distinto para medir marcadores y vigilados.");
            postAs("/api/threads/" + threadId + "/bookmark", reader, null).andExpect(status().isOk());
            postAs("/api/threads/" + threadId + "/watch", reader, null).andExpect(status().isOk());
        }

        long bookmarks = statementsOf(() -> getAs("/api/bookmarks?size=15", reader).andExpect(status().isOk()));
        long watched = statementsOf(() -> getAs("/api/watched?size=15", reader).andExpect(status().isOk()));

        // The reader, the page (threads fetched with it) and its count, then
        // tags, latest visible message, author cards and their settings once
        // each whatever the length (measured: 8 and 8). Each list used to
        // render its rows one by one —tags, latest message, author card and
        // its settings per row, plus one read per thread in bookmarks—
        // (measured: 29 and 23 with six).
        assertThat(bookmarks).as("member listing six bookmarks").isLessThanOrEqualTo(9);
        assertThat(watched).as("member listing six watched threads").isLessThanOrEqualTo(9);
    }

    @Test
    void theModerationConsoleCostsTheSameWhateverItsQueues() throws Exception {
        String admin = login("admin", "Serenidad2026");
        // Six reports over messages of six different authors, six sanctions
        // with an appeal each and the audit trail those actions wrote.
        for (int i = 0; i < 6; i++) {
            String name = registerNamed("budgetmod" + i);
            String member = login(name, "Serenidad123");
            long threadId = createThread(member, "desahogo", "Hilo denunciado numero " + i,
                    "Un mensaje que alguien va a denunciar para medir la consola.");
            long postId = jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").path(0)
                    .path("id").asLong();
            postAs("/api/reports", admin, "{\"postId\":" + postId + ",\"reason\":\"Medida de presupuesto\","
                    + "\"category\":\"SPAM\"}").andExpect(status().isCreated());
            postAs("/api/moderation/users/" + name + "/ban", admin,
                    "{\"reason\":\"Sancion de presupuesto\",\"durationSeconds\":3600}").andExpect(status().isOk());
            postAs("/api/appeals", member, "{\"message\":\"Apelacion de presupuesto numero " + i + ".\"}")
                    .andExpect(status().isCreated());
        }

        long reports = statementsOf(() -> getAs("/api/reports?status=OPEN&size=20", admin)
                .andExpect(status().isOk()));
        long log = statementsOf(() -> getAs("/api/moderation/log?size=20", admin).andExpect(status().isOk()));
        long overview = statementsOf(() -> getAs("/api/moderation/overview", admin).andExpect(status().isOk()));
        long bans = statementsOf(() -> getAs("/api/moderation/bans?size=20", admin).andExpect(status().isOk()));
        long appeals = statementsOf(() -> getAs("/api/moderation/appeals?status=PENDING&size=20", admin)
                .andExpect(status().isOk()));

        // Measured: 5, 5, 14, 4 and 4 (the moderator, the page, and the
        // subjects of the whole page in one or two reads; the dashboard is
        // eleven counters), plus the count query of a page once the suite has
        // filled more rows than it shows. The queues used to render row by
        // row: 23 for six reports (reporter, message and author each), 11 for
        // six sanctions and 17 for six appeals.
        assertThat(reports).as("report queue of six").isLessThanOrEqualTo(7);
        assertThat(log).as("audit trail page").isLessThanOrEqualTo(7);
        assertThat(overview).as("dashboard counters").isLessThanOrEqualTo(15);
        assertThat(bans).as("ban book of six").isLessThanOrEqualTo(6);
        assertThat(appeals).as("six pending appeals").isLessThanOrEqualTo(6);
    }

    @Test
    void theAdminConsoleCostsTheSameWhateverItsTables() throws Exception {
        String admin = login("admin", "Serenidad2026");
        // Six invitations, six word filters, six deleted messages of six
        // members with a warning each, and the access trail they wrote.
        String first = null;
        for (int i = 0; i < 6; i++) {
            String name = registerNamed("budgetadm" + i);
            first = first == null ? name : first;
            String member = login(name, "Serenidad123");
            long threadId = createThread(member, "desahogo", "Hilo administrado numero " + i,
                    "Un mensaje que la administracion va a borrar para medir la consola.");
            long postId = jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").path(0)
                    .path("id").asLong();
            postAs("/api/admin/invites", admin, "{\"note\":\"Invitacion de presupuesto " + i + "\",\"validDays\":7}")
                    .andExpect(status().isCreated());
            postAs("/api/admin/word-filters", admin, "{\"pattern\":\"presupuesto" + i + "\",\"action\":\"QUARANTINE\"}")
                    .andExpect(status().isCreated());
            postAs("/api/moderation/users/" + name + "/warn", admin,
                    "{\"reason\":\"Aviso de presupuesto\",\"points\":1}").andExpect(status().isOk());
            deleteAs("/api/threads/" + threadId, admin).andExpect(status().isOk());
        }

        long members = statementsOf(() -> getAs("/api/members?sort=newest&size=50&q=budgetadm", admin)
                .andExpect(status().isOk()));
        long access = statementsOf(() -> getAs("/api/admin/audit?size=25", admin).andExpect(status().isOk()));
        long invites = statementsOf(() -> getAs("/api/admin/invites", admin).andExpect(status().isOk()));
        long filters = statementsOf(() -> getAs("/api/admin/word-filters", admin).andExpect(status().isOk()));
        long deleted = statementsOf(() -> getAs("/api/admin/records/deleted?entity=forum_threads&size=25", admin)
                .andExpect(status().isOk()));
        long changes = statementsOf(() -> getAs("/api/admin/records/changes?entity=posts&limit=50", admin)
                .andExpect(status().isOk()));
        String warned = first;
        long history = statementsOf(() -> getAs("/api/moderation/users/" + warned + "/history", admin)
                .andExpect(status().isOk()));

        // Measured: 4, 4, 4, 5, 3, 3 and 6 —the administrator, their permission
        // where the route asks for one, the rows and their count— with no
        // per-row read anywhere. Pinned so a future card or join cannot bring
        // one in unnoticed.
        assertThat(members).as("member table search").isLessThanOrEqualTo(5);
        assertThat(access).as("access audit page").isLessThanOrEqualTo(5);
        assertThat(invites).as("six invitations").isLessThanOrEqualTo(5);
        assertThat(filters).as("six word filters").isLessThanOrEqualTo(6);
        assertThat(deleted).as("six deleted threads").isLessThanOrEqualTo(4);
        assertThat(changes).as("changed messages").isLessThanOrEqualTo(4);
        assertThat(history).as("member moderation history").isLessThanOrEqualTo(7);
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

    private org.springframework.test.web.servlet.ResultActions search(String query, String token, String filters)
            throws Exception {
        return mockMvc.perform(withToken(get("/api/search" + filters).param("q", query), token));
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
