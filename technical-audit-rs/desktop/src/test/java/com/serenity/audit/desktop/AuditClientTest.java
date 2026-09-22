package com.serenity.audit.desktop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class AuditClientTest {

    private FakeAuditServer server;
    private AuditClient client;

    @BeforeEach
    void start() throws IOException {
        server = new FakeAuditServer();
        client = new AuditClient(server.url() + "/");
    }

    @AfterEach
    void stop() {
        server.close();
    }

    @Test
    void healthNeedsNoSession() throws Exception {
        Map<String, Object> health = client.health();
        assertEquals("ok", Json.str(health, "status"));
        assertNull(server.authHeaders.get(0));
        assertFalse(client.hasSession());
    }

    @Test
    void loginStoresTheTokenAndSendsItAsBearer() throws Exception {
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        assertTrue(client.hasSession());
        assertEquals("ana", client.username());
        client.whoami();
        assertEquals("Bearer " + FakeAuditServer.TOKEN, server.authHeaders.get(server.authHeaders.size() - 1));
    }

    @Test
    void badCredentialsSurfaceTheServerMessage() {
        AuditClient.ApiError error = assertThrows(AuditClient.ApiError.class,
                () -> client.login(FakeAuditServer.USER, "mala"));
        assertEquals(401, error.status());
        assertEquals("credenciales incorrectas", error.getMessage());
        assertFalse(client.hasSession());
    }

    @Test
    void expiredSessionIsDistinguishedAndForgotten() throws Exception {
        AuditClient stale = new AuditClient(server.url());
        assertThrows(AuditClient.SessionExpired.class, stale::whoami);
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        client.logout();
        assertFalse(client.hasSession());
        assertTrue(server.requests.contains("POST /api/logout"));
    }

    @Test
    void searchEncodesTheQueryAndWindow() throws Exception {
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        Model.SearchResult result = Model.SearchResult.from(
                client.search("level:error \"dos palabras\"", 100, 200, 50, 10, "level,source"));
        String request = server.requests.get(server.requests.size() - 1);
        assertTrue(request.startsWith("GET /api/search?q=level%3Aerror+%22dos+palabras%22&from=100&to=200"
                + "&limit=50&offset=10&facets=level%2Csource"), request);
        assertEquals(3, result.total());
        assertEquals(3, result.items().size());
        assertEquals("ERROR", result.items().get(0).level());
        assertEquals(500L, result.items().get(0).httpStatus());
        assertNull(result.items().get(2).httpStatus());
        assertEquals(1, result.clauses().size());
        assertEquals("level:ERROR", result.clauses().get(0).text());
        assertEquals(1L, result.byLevel().get("ERROR"));
        assertEquals(3, result.histogram().size());
        assertEquals(2, result.facets().size());
        assertEquals("api", result.facets().get(1).values().get(0).value());
    }

    @Test
    void queryErrorsCome400WithTheExplanation() throws Exception {
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        AuditClient.ApiError error = assertThrows(AuditClient.ApiError.class,
                () -> client.search("color:rojo", 0, 1, 10, 0, null));
        assertEquals(400, error.status());
        assertTrue(error.getMessage().contains("color"));
    }

    @Test
    void resolveOnceThenConflict() throws Exception {
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        client.resolve(1);
        AuditClient.ApiError again = assertThrows(AuditClient.ApiError.class, () -> client.resolve(1));
        assertEquals(409, again.status());
        assertEquals(3, client.resolveMatching("level:error", 0, 10));
    }

    @Test
    void viewsRoundTrip() throws Exception {
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        assertEquals(1, client.views().size());
        client.saveView("Ráfaga", "source:api", "abs:1:2");
        List<Object> views = client.views();
        assertEquals(2, views.size());
        Model.View saved = Model.View.from(Json.obj(views.get(1)));
        assertEquals("Ráfaga", saved.name());
        assertEquals("abs:1:2", saved.range());
        AuditClient.ApiError duplicate = assertThrows(AuditClient.ApiError.class,
                () -> client.saveView("ráfaga", "", "1h"));
        assertEquals(409, duplicate.status());
        client.deleteView(saved.id());
        assertEquals(1, client.views().size());
        assertEquals(404, assertThrows(AuditClient.ApiError.class, () -> client.deleteView(99)).status());
    }

    @Test
    void metricsAndRelatedAndCsv() throws Exception {
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        List<Object> latest = client.metricsLatest();
        assertEquals(3, latest.size());
        Model.MetricLatest heap = Model.MetricLatest.from(Json.obj(latest.get(1)));
        assertEquals("bytes", heap.unit());
        assertEquals(20, client.metricSeries("http.requests", 0, 10).size());
        Map<String, Object> related = client.related(1, 300);
        assertEquals(1, Json.list(related.get("by_correlation")).size());
        String csv = client.exportCsv("", 0, 10);
        assertTrue(csv.startsWith("id,level,source\n"));
        assertEquals(3, csv.lines().count());
    }

    @Test
    void unreachableServiceExplainsItself() {
        AuditClient nowhere = new AuditClient("http://127.0.0.1:1");
        IOException error = assertThrows(IOException.class, nowhere::health);
        assertTrue(error.getMessage().contains("no hay servicio"), error.getMessage());
    }
}
