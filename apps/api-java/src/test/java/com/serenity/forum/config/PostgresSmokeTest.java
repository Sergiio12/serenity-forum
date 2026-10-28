package com.serenity.forum.config;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.DefaultParameterNameDiscoverer;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ValueConstants;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import com.serenity.forum.support.BaseIntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Starts the complete application against PostgreSQL when explicitly enabled
 * ({@code SERENITY_RUN_POSTGRES_TESTS=true}; {@code scripts-agent-ai/postgres-smoke.sh}
 * does it against an embedded server). The context itself is half the test:
 * Flyway applies the PostgreSQL dialect of every migration and Hibernate
 * validates the entities against the resulting schema. The other half walks
 * the paths that behaved differently on the production engine: PostgreSQL
 * refuses a write inside a read-only transaction and does not cast booleans to
 * integers, two things H2 lets through, so the rest of the suite cannot see them.
 *
 * <p>The expected migration count is read from the classpath, not written here:
 * a number typed by hand went stale (it said 45 with 49 migrations on disk) and
 * nobody noticed, because this class only runs when asked.
 */
@ActiveProfiles("postgres")
// The demo accounts the stories sign in with: `postgres` no longer seeds them by default (S-68).
@TestPropertySource(properties = "serenity.seed-demo-data=true")
@EnabledIfEnvironmentVariable(named = "SERENITY_RUN_POSTGRES_TESTS", matches = "true")
class PostgresSmokeTest extends BaseIntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private RequestMappingHandlerMapping mappings;

    @Test
    void appliesEveryMigrationAndValidatesTheCurrentSchema() throws IOException {
        assertThat(jdbc.queryForObject("SELECT version()", String.class)).startsWith("PostgreSQL");

        int onDisk = migrationsOnDisk();
        assertThat(onDisk).as("migraciones en db/migration-postgres").isGreaterThanOrEqualTo(49);
        List<Map<String, Object>> history = jdbc.queryForList(
                "SELECT version, success FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank");
        assertThat(history).as("una fila de flyway_schema_history por migración").hasSize(onDisk);
        assertThat(history).allSatisfy(row -> assertThat(row.get("success")).isEqualTo(Boolean.TRUE));
        assertThat(history.get(history.size() - 1).get("version")).isEqualTo(String.valueOf(onDisk));
    }

    @Test
    void theNewestMigrationsLeftTheirMarkOnTheSchema() {
        // V27 renamed invite_codes.created_by (the H2 spelling of that rename was
        // what broke PostgreSQL deployments); V45 added the resources wiki; V49 the
        // self-service deletion column (ADR 0018).
        assertThat(columnExists("invite_codes", "created_by_name")).isTrue();
        assertThat(jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM information_schema.tables
                WHERE table_schema = current_schema() AND table_name = 'forum_resources'
                """, Integer.class)).isEqualTo(1);
        assertThat(columnExists("users", "deletion_requested_at")).isTrue();
        // V58 preserves the wall target in both the live row and its audit history.
        assertThat(columnExists("notifications", "target_profile_username")).isTrue();
        assertThat(columnExists("notifications_aud", "target_profile_username")).isTrue();
    }

    @Test
    void aMemberCanWriteSearchAndExportOnTheProductionEngine() throws Exception {
        String username = registerNamed("pg_humo");
        String token = login(username, "Serenidad123");
        long threadId = createThread(token, "ansiedad", "Humo sobre PostgreSQL",
                "Primer mensaje escrito contra el motor de producción.");
        postAs("/api/threads/" + threadId + "/posts", token, """
                {"content":"Y una respuesta, para que haya dos mensajes y una última palabra."}
                """).andExpect(status().isCreated());
        putAs("/api/mood/today", token, """
                {"mood":3,"note":"Probando el motor."}
                """).andExpect(status().isOk());

        getAs("/api/threads/" + threadId, token).andExpect(status().isOk());
        getAs("/api/categories", token).andExpect(status().isOk());
        getAs("/api/search?q=PostgreSQL", token).andExpect(status().isOk());
        getAs("/api/members/" + username, token).andExpect(status().isOk());
        getAs("/api/notifications", token).andExpect(status().isOk());

        // A member who never opened the settings page has no settings row: the
        // export must answer with the defaults, not try to insert one inside its
        // read-only transaction (a 500 on PostgreSQL until 2.104.3).
        JsonNode export = jsonOf(getAs("/api/members/me/export", token).andExpect(status().isOk()));
        assertThat(export.path("settings").has("dmPolicy")).isTrue();
        assertThat(export.path("threads").path("count").asInt()).isEqualTo(1);
        assertThat(export.path("posts").path("count").asInt()).isEqualTo(2);
        assertThat(export.path("moodEntries").path("count").asInt()).isEqualTo(1);
    }

    @Test
    void theStaffConsoleReadsItsQueuesOnTheProductionEngine() throws Exception {
        String admin = login("admin", "Serenidad2026");
        getAs("/api/moderation/overview", admin).andExpect(status().isOk());
        getAs("/api/reports?status=OPEN", admin).andExpect(status().isOk());
        getAs("/api/moderation/log", admin).andExpect(status().isOk());
        getAs("/api/moderation/log?action=WARN", admin).andExpect(status().isOk());
        getAs("/api/moderation/log?moderator=admin", admin).andExpect(status().isOk());
        getAs("/api/moderation/log?action=WARN&moderator=admin", admin).andExpect(status().isOk());
        getAs("/api/admin/audit?actor=admin&action=invite_created", admin).andExpect(status().isOk());
        getAs("/api/moderation/safety", admin).andExpect(status().isOk());
        getAs("/api/admin/audit", admin).andExpect(status().isOk());
        getAs("/api/stats", admin).andExpect(status().isOk());
    }

    /**
     * Every GET route the API exposes, read from Spring at runtime so a new
     * controller joins the sweep by existing, answered as admin and as a plain
     * member: nothing may end in 5xx on PostgreSQL. 404s and 403s are fine
     * (the sweep substitutes path variables with whatever it has at hand); a
     * 500 is a query H2 accepted and the production engine does not. Two of
     * the bugs this class found came from routes nobody had listed by hand.
     */
    @Test
    void noGetRouteEndsInAServerErrorOnTheProductionEngine() throws Exception {
        String username = registerNamed("pg_barrido");
        String member = login(username, "Serenidad123");
        String admin = login("admin", "Serenidad2026");
        long threadId = createThread(member, "ansiedad", "Barrido de rutas sobre PostgreSQL",
                "Un hilo para que las rutas con identificador tengan algo que devolver.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, member))
                .path("posts").path("items").path(0).path("id").asLong();
        assertThat(postId).isPositive();
        Map<String, String> values = new LinkedHashMap<>();
        values.put("username", username);
        values.put("slug", "ansiedad");
        values.put("categorySlug", "ansiedad");
        values.put("threads/{id}", String.valueOf(threadId));
        values.put("posts/{id}", String.valueOf(postId));
        values.put("entity", "posts");
        values.put("id", String.valueOf(postId));
        values.put("ref", "1");
        values.put("q", "hilo");

        List<String> failures = new ArrayList<>();
        Map<Integer, Integer> byStatus = new TreeMap<>();
        Set<String> routes = getRoutes();
        for (String route : routes) {
            if (route.contains("/stream")) {
                continue; // SSE: no termina nunca bajo MockMvc
            }
            String uri = fill(route, values);
            for (String token : List.of(admin, member)) {
                int status = getAs(uri, token).andReturn().getResponse().getStatus();
                byStatus.merge(status, 1, Integer::sum);
                if (status >= 500) {
                    failures.add(uri + " → " + status);
                }
            }
        }
        System.out.println("Barrido GET sobre PostgreSQL: " + routes.size() + " rutas, estados " + byStatus);
        assertThat(failures).as("rutas GET con 5xx en PostgreSQL").isEmpty();
        // Un barrido que no llega a las rutas no es un barrido: la API tiene más de
        // noventa GET y la mayoría responde 200 a quien tiene permiso.
        assertThat(routes).hasSizeGreaterThanOrEqualTo(90);
        assertThat(byStatus.getOrDefault(200, 0)).isGreaterThanOrEqualTo(100);
    }

    private Set<String> getRoutes() {
        Set<String> routes = new TreeSet<>();
        for (Map.Entry<RequestMappingInfo, HandlerMethod> entry : mappings.getHandlerMethods().entrySet()) {
            RequestMappingInfo info = entry.getKey();
            if (!info.getMethodsCondition().getMethods().contains(RequestMethod.GET)
                    || info.getPathPatternsCondition() == null) {
                continue;
            }
            String query = requiredQuery(entry.getValue());
            for (var pattern : info.getPathPatternsCondition().getPatterns()) {
                routes.add(pattern.getPatternString() + query);
            }
        }
        return routes;
    }

    private static String requiredQuery(HandlerMethod handler) {
        StringBuilder query = new StringBuilder();
        for (var parameter : handler.getMethodParameters()) {
            RequestParam annotation = parameter.getParameterAnnotation(RequestParam.class);
            if (annotation == null || !annotation.required()
                    || !ValueConstants.DEFAULT_NONE.equals(annotation.defaultValue())) {
                continue; // opcional o con valor por defecto
            }
            parameter.initParameterNameDiscovery(new DefaultParameterNameDiscoverer());
            String name = annotation.name().isEmpty() ? annotation.value() : annotation.name();
            if (name.isEmpty()) {
                name = parameter.getParameterName();
            }
            query.append(query.isEmpty() ? '?' : '&').append(name).append("={").append(name).append('}');
        }
        return query.toString();
    }

    private static String fill(String route, Map<String, String> values) {
        String uri = route;
        for (Map.Entry<String, String> value : values.entrySet()) {
            String key = value.getKey();
            if (key.contains("/")) {
                uri = uri.replace(key, key.substring(0, key.indexOf('{')) + value.getValue());
            } else {
                uri = uri.replace("{" + key + "}", value.getValue());
            }
        }
        return uri.replaceAll("\\{[^}]+}", "1");
    }

    private boolean columnExists(String table, String column) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = ? AND column_name = ?
                """, Integer.class, table, column);
        return count != null && count == 1;
    }

    private static int migrationsOnDisk() throws IOException {
        Resource[] files = new PathMatchingResourcePatternResolver()
                .getResources("classpath*:db/migration-postgres/V*__*.sql");
        return files.length;
    }
}
