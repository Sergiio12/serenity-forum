package com.serenity.forum.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The denormalised counters under simultaneous requests, on the production
 * engine. H2 runs the suite one request at a time, so a read-modify-write on
 * {@code like_count}, {@code likes_received} or {@code reply_count} never
 * loses an update there; PostgreSQL serves the requests in parallel and the
 * last writer wins unless the row is locked first (S-71). A crowd reacts to
 * one message and replies to one thread at the same instant; every request
 * must succeed and every counter must end exactly at the size of the crowd.
 *
 * <p>Runs only with {@code SERENITY_RUN_POSTGRES_TESTS=true}
 * ({@code scripts-agent-ai/postgres-smoke.sh}).
 */
@ActiveProfiles("postgres")
@TestPropertySource(properties = "serenity.seed-demo-data=true")
@EnabledIfEnvironmentVariable(named = "SERENITY_RUN_POSTGRES_TESTS", matches = "true")
class PostgresConcurrencyTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";
    private static final int CROWD = 8;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void simultaneousReactionsAndRepliesKeepTheCountersExact() throws Exception {
        String author = registerNamed("pg_cuenta");
        String authorToken = login(author, PASSWORD);
        long threadId = jsonOf(postAs("/api/categories/off-topic/threads", authorToken, """
                {"title":"Hilo para contar a la vez",
                 "content":"Ocho personas reaccionan y responden en el mismo instante."}
                """)).path("id").asLong();
        long openingId = jsonOf(getAs("/api/threads/" + threadId, authorToken))
                .path("posts").path("items").path(0).path("id").asLong();
        List<String> crowd = new ArrayList<>();
        for (int i = 0; i < CROWD; i++) {
            crowd.add(login(registerNamed("pg_multitud"), PASSWORD));
        }

        List<Integer> reactions = atOnce(crowd,
                token -> postAs("/api/posts/" + openingId + "/react", token, "{\"type\":\"LIKE\"}"));
        List<Integer> replies = atOnce(crowd, token -> postAs("/api/threads/" + threadId + "/posts", token,
                "{\"content\":\"Respuesta simultánea para el contador del hilo.\"}"));

        assertThat(reactions).as("reacciones simultáneas").allMatch(status -> status / 100 == 2);
        assertThat(replies).as("respuestas simultáneas").allMatch(status -> status / 100 == 2);
        JsonNode thread = jsonOf(getAs("/api/threads/" + threadId, authorToken));
        assertThat(thread.path("replyCount").asLong()).as("reply_count del hilo").isEqualTo(CROWD);
        assertThat(thread.path("posts").path("items").size()).as("mensajes visibles").isEqualTo(CROWD + 1);
        Integer likeCount = jdbc.queryForObject("select like_count from posts where id = ?", Integer.class, openingId);
        assertThat(likeCount).as("like_count del mensaje").isEqualTo(CROWD);
        JsonNode member = jsonOf(getAs("/api/members/" + author, authorToken)).path("member");
        assertThat(member.path("likesReceived").asLong()).as("likes_received de la autora").isEqualTo(CROWD);
        assertThat(member.path("postCount").asLong()).as("post_count de la autora").isEqualTo(1);
    }

    @Test
    void theSameWriteTwiceAtOnceNeverEndsInAServerError() throws Exception {
        String owner = registerNamed("pg_doble");
        String ownerToken = login(owner, PASSWORD);
        String other = registerNamed("pg_otra");
        String otherToken = login(other, PASSWORD);
        long threadId = jsonOf(postAs("/api/categories/off-topic/threads", ownerToken, """
                {"title":"Hilo para el doble clic","content":"Dos pulsaciones en el mismo instante."}
                """)).path("id").asLong();
        long openingId = jsonOf(getAs("/api/threads/" + threadId, ownerToken))
                .path("posts").path("items").path(0).path("id").asLong();
        List<String> twice = List.of(otherToken, otherToken);

        Map<String, List<Integer>> outcomes = new LinkedHashMap<>();
        outcomes.put("follow", atOnce(twice, token -> postAs("/api/members/" + owner + "/follow", token, null)));
        outcomes.put("bookmark", atOnce(twice, token -> postAs("/api/threads/" + threadId + "/bookmark", token, null)));
        outcomes.put("watch", atOnce(twice, token -> postAs("/api/threads/" + threadId + "/watch", token, null)));
        outcomes.put("thank", atOnce(twice, token -> postAs("/api/posts/" + openingId + "/thank", token, "{}")));
        outcomes.put("tag watch", atOnce(twice, token -> postAs("/api/tags/respiracion/watch", token, "{}")));
        outcomes.put("digest", atOnce(twice, token -> postAs("/api/digest", token, null)));
        String wanted = "pg_gemela" + System.nanoTime() % 100_000;
        outcomes.put("register", atOnce(List.of("", ""), token -> mockMvc.perform(
                org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/auth/register")
                        .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                        .content("{\"ageConfirmed\":true,\"username\":\"" + wanted + "\",\"email\":\"" + wanted
                                + "@test.local\",\"password\":\"Serenidad123\"}"))));

        System.out.println("Escrituras dobles sobre PostgreSQL: " + outcomes);
        outcomes.forEach((name, statuses) -> assertThat(statuses).as(name + " simultáneo")
                .allMatch(status -> status < 500));
        assertThat(outcomes.get("register")).as("alta gemela").containsExactlyInAnyOrder(201, 409);
        JsonNode profile = jsonOf(getAs("/api/members/" + owner, ownerToken));
        assertThat(profile.path("followersCount").asLong()).as("seguidores tras el doble follow").isEqualTo(1);
        Integer followRows = jdbc.queryForObject("select count(*) from user_follows f "
                + "join users u on u.id = f.followed_id where u.username = ?", Integer.class, owner);
        assertThat(followRows).isEqualTo(1);
    }

    /** Fires one request per token at the same instant and returns the statuses in order. */
    private List<Integer> atOnce(List<String> tokens, Request request) throws Exception {
        CyclicBarrier gate = new CyclicBarrier(tokens.size());
        ExecutorService pool = Executors.newFixedThreadPool(tokens.size());
        try {
            List<Future<Integer>> pending = new ArrayList<>();
            for (String token : tokens) {
                Callable<Integer> call = () -> {
                    gate.await();
                    return request.perform(token).andReturn().getResponse().getStatus();
                };
                pending.add(pool.submit(call));
            }
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> future : pending) {
                statuses.add(future.get());
            }
            return statuses;
        } finally {
            pool.shutdownNow();
        }
    }

    @FunctionalInterface
    private interface Request {
        ResultActions perform(String token) throws Exception;
    }
}
