package com.serenity.forum.config;

import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

import com.serenity.forum.support.BaseIntegrationTest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * The writes of the API, walked on PostgreSQL. {@link PostgresSmokeTest} sweeps
 * every GET route; the mutations cannot be swept blindly (each needs a body and
 * a state to act on), so this class walks them as three stories: a member who
 * uses the community, the staff who moderates it, and the administrator who
 * shapes it. Every step must succeed —a 4xx here is a wrong body or a wrong
 * state in the test, a 5xx is a query H2 accepted and the production engine
 * does not— and the steps are recorded instead of thrown, so one failure does
 * not hide the ones after it.
 *
 * <p>Runs only with {@code SERENITY_RUN_POSTGRES_TESTS=true}
 * ({@code scripts-agent-ai/postgres-smoke.sh}, CI job {@code postgres}).
 */
@ActiveProfiles("postgres")
// The demo accounts the stories sign in with: `postgres` no longer seeds them by default (S-68).
@TestPropertySource(properties = "serenity.seed-demo-data=true")
@EnabledIfEnvironmentVariable(named = "SERENITY_RUN_POSTGRES_TESTS", matches = "true")
class PostgresWriteSmokeTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @org.springframework.beans.factory.annotation.Autowired
    private com.serenity.forum.support.MailRecorder mailbox;

    @org.springframework.beans.factory.annotation.Autowired
    private com.serenity.forum.security.TotpService totp;

    private final List<String> failures = new ArrayList<>();
    private int steps;

    @BeforeEach
    void resetLedger() {
        failures.clear();
        steps = 0;
    }

    @Test
    void aMemberCanUseTheWholeCommunityOnTheProductionEngine() throws Exception {
        String author = registerNamed("pg_autora");
        String friend = registerNamed("pg_amiga");
        String authorToken = login(author, PASSWORD);
        String friendToken = login(friend, PASSWORD);

        long threadId = threadWrites(authorToken, friendToken);
        socialWrites(author, friend, authorToken, friendToken, threadId);
        accountWrites(authorToken);

        System.out.println("Escrituras de miembro sobre PostgreSQL: " + steps + " pasos");
        assertThat(failures).as("escrituras de miembro con respuesta inesperada en PostgreSQL").isEmpty();
        assertThat(steps).isGreaterThanOrEqualTo(40);
    }

    @Test
    void theStaffCanModerateOnTheProductionEngine() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String member = registerNamed("pg_moderada");
        String reporter = registerNamed("pg_denuncia");
        String memberToken = login(member, PASSWORD);
        String reporterToken = login(reporter, PASSWORD);
        long threadId = createThread(memberToken, "ansiedad", "Hilo que la moderación va a tocar",
                "Un mensaje normal, para que haya algo que denunciar, fijar y mover.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, memberToken))
                .path("posts").path("items").path(0).path("id").asLong();

        reportWrites(admin, reporterToken, postId);
        sanctionWrites(admin, member, memberToken, reporter);
        contentModerationWrites(admin, memberToken, threadId, postId);
        safetyWrites(admin, memberToken, threadId);

        System.out.println("Escrituras de moderación sobre PostgreSQL: " + steps + " pasos");
        assertThat(failures).as("escrituras de moderación con respuesta inesperada en PostgreSQL").isEmpty();
        assertThat(steps).isGreaterThanOrEqualTo(40);
    }

    @Test
    void theAdministratorCanShapeTheBoardOnTheProductionEngine() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String stamp = Long.toString(System.nanoTime() % 1_000_000);

        structureWrites(admin, stamp);
        publicationWrites(admin, stamp);
        vocabularyWrites(admin, stamp);
        accessWrites(admin);

        System.out.println("Escrituras de administración sobre PostgreSQL: " + steps + " pasos");
        assertThat(failures).as("escrituras de administración con respuesta inesperada en PostgreSQL").isEmpty();
        assertThat(steps).isGreaterThanOrEqualTo(20);
    }

    /**
     * The account-security routes added after the first smoke (2.104): step-up,
     * second factor, passkeys, password recovery, the security trail export and
     * the CSP report sink. S-67 showed that a write hidden in a read-only
     * transaction only surfaces here, so every flow that writes must pass once
     * on the production engine.
     */
    @Test
    void theSecurityFlowsWorkOnTheProductionEngine() throws Exception {
        String username = registerNamed("pg_segura");
        String token = login(username, PASSWORD);

        token = stepUpWrites(token);
        secondFactorWrites(token);
        passkeyWrites(token);
        recoveryWrites(username);
        trailWrites();

        System.out.println("Escrituras de seguridad de cuenta sobre PostgreSQL: " + steps + " pasos");
        assertThat(failures).as("flujos de seguridad con respuesta inesperada en PostgreSQL").isEmpty();
        assertThat(steps).isGreaterThanOrEqualTo(17);
    }

    // ---- Member: threads, posts, polls ----

    private long threadWrites(String authorToken, String friendToken) throws Exception {
        JsonNode thread = write(postAs("/api/categories/off-topic/threads", authorToken, """
                {"title":"Hilo completo sobre PostgreSQL","content":"Apertura con encuesta y etiquetas.",
                 "tags":["respiracion"],
                 "poll":{"question":"¿Qué motor?","options":["PostgreSQL","H2","Los dos"]}}
                """));
        long threadId = thread.path("id").asLong();
        long optionId = thread.path("poll").path("options").path(0).path("id").asLong();
        long openingId = jsonOf(getAs("/api/threads/" + threadId, authorToken))
                .path("posts").path("items").path(0).path("id").asLong();
        long replyId = write(postAs("/api/threads/" + threadId + "/posts", friendToken,
                "{\"content\":\"Una respuesta de la amiga, con cuerpo suficiente.\"}")).path("id").asLong();

        write(putAs("/api/posts/" + replyId, friendToken,
                "{\"content\":\"Respuesta corregida por su autora.\",\"reason\":\"Erratas\"}"));
        write(postAs("/api/posts/" + replyId + "/react", authorToken, "{\"type\":\"LIKE\"}"));
        write(postAs("/api/posts/" + replyId + "/thank", authorToken, "{}"));
        write(postAs("/api/threads/" + threadId + "/best-answer/" + replyId, authorToken, null));
        write(deleteAs("/api/threads/" + threadId + "/best-answer", authorToken));
        write(putAs("/api/threads/" + threadId + "/tags", authorToken, "{\"tags\":[\"respiracion\",\"calma\"]}"));
        write(putAs("/api/threads/" + threadId + "/prefix", authorToken, "{\"prefix\":null}"));
        write(postAs("/api/threads/" + threadId + "/bookmark", friendToken, null));
        write(postAs("/api/threads/" + threadId + "/watch", friendToken, null));
        write(postAs("/api/threads/" + threadId + "/poll/vote", friendToken, "{\"optionId\":" + optionId + "}"));
        write(postAs("/api/threads/" + threadId + "/poll/close", authorToken, null));
        JsonNode history = jsonOf(getAs("/api/posts/" + replyId + "/edit-history", friendToken));
        long revisionId = history.path(0).path("id").asLong();
        if (revisionId > 0) {
            write(postAs("/api/posts/" + replyId + "/edit-history/" + revisionId + "/restore", friendToken, null));
        }
        write(postAs("/api/reports", friendToken,
                "{\"postId\":" + openingId + ",\"reason\":\"Denuncia de prueba sobre PostgreSQL\"}"));
        write(deleteAs("/api/posts/" + replyId, friendToken));
        return threadId;
    }

    // ---- Member: wall, follows, conversations, markers ----

    private void socialWrites(String author, String friend, String authorToken, String friendToken, long threadId)
            throws Exception {
        write(postAs("/api/members/" + friend + "/follow", authorToken, null));
        long wallId = write(postAs("/api/members/" + author + "/wall", friendToken,
                "{\"body\":\"Mensaje de muro escrito sobre el motor de producción.\"}")).path("id").asLong();
        write(postAs("/api/profile-posts/" + wallId + "/like", authorToken, null));
        long commentId = write(postAs("/api/profile-posts/" + wallId + "/comments", authorToken,
                "{\"body\":\"Comentario al mensaje del muro.\"}")).path("comments").path(0).path("id").asLong();
        write(postAs("/api/profile-posts/comments/" + commentId + "/like", friendToken, "{}"));
        write(putAs("/api/profile-posts/" + wallId, friendToken, "{\"body\":\"Mensaje de muro editado.\"}"));
        write(deleteAs("/api/profile-posts/" + wallId, friendToken));
        write(deleteAs("/api/members/" + friend + "/follow", authorToken));

        long conversationId = write(postAs("/api/conversations", authorToken, """
                {"title":"Charla sobre el motor","recipients":["%s"],"message":"¿Probamos PostgreSQL juntas?"}
                """.formatted(friend))).path("id").asLong();
        write(postAs("/api/conversations/" + conversationId + "/messages", friendToken,
                "{\"body\":\"Claro, cuando quieras.\"}"));
        write(postAs("/api/conversations/" + conversationId + "/read", authorToken, null));
        write(postAs("/api/conversations/" + conversationId + "/leave", friendToken, null));

        write(putAs("/api/members/" + friend + "/ignore", authorToken, "{}"));
        write(deleteAs("/api/members/" + friend + "/ignore", authorToken));
        write(postAs("/api/tags/respiracion/watch", friendToken, "{}"));
        write(deleteAs("/api/tags/respiracion/watch", friendToken));
        write(postAs("/api/categories/off-topic/read", friendToken, "{}"));
        write(postAs("/api/categories/off-topic/visit", friendToken, null));
        write(postAs("/api/categories/read-all", friendToken, "{}"));
        JsonNode notifications = jsonOf(getAs("/api/notifications", friendToken));
        long notificationId = notifications.path("items").path(0).path("id").asLong();
        if (notificationId > 0) {
            write(postAs("/api/notifications/" + notificationId + "/read", friendToken, null));
        }
        write(postAs("/api/notifications/read-all", friendToken, null));
        write(postAs("/api/notifications/stream-ticket", friendToken, null));
        write(postAs("/api/presence/ping", friendToken, "{\"section\":\"threads/" + threadId + "\"}"));
    }

    // ---- Member: profile, settings, devices, account ----

    private void accountWrites(String token) throws Exception {
        write(putAs("/api/members/me", token,
                "{\"bio\":\"Probando el motor de producción.\",\"location\":\"Madroñera\"}"));
        write(putAs("/api/members/me/settings", token,
                "{\"showOnline\":false,\"dmPolicy\":\"FOLLOWING\",\"wallPolicy\":\"EVERYONE\","
                        + "\"notifyMentions\":true}"));
        write(putAs("/api/mood/today", token, "{\"mood\":4,\"note\":\"Tranquila.\"}"));
        digestWrites(token);
        // Web push stays out: without VAPID keys the API answers 400 by design,
        // and its storage is covered on H2 with keys of its own (WebPushFlowTest).
        write(postAs("/api/auth/2fa/setup", token, null));
        write(postAs("/api/members/me/deletion", token, "{\"password\":\"" + PASSWORD + "\"}"));
        write(deleteAs("/api/members/me/deletion", token));
        String fresh = write(postAs("/api/auth/change-password", token,
                "{\"currentPassword\":\"" + PASSWORD + "\",\"newPassword\":\"OtraClave12345\"}"))
                .path("token").asText();
        write(postAs("/api/auth/logout-sessions", fresh, null));
    }

    // ---- Staff: reports and appeals ----

    private void reportWrites(String admin, String reporterToken, long postId) throws Exception {
        long first = write(postAs("/api/reports", reporterToken,
                "{\"postId\":" + postId + ",\"reason\":\"Primera denuncia de prueba\"}")).path("id").asLong();
        write(postAs("/api/reports/" + first + "/dismiss", admin, "{\"note\":\"Sin recorrido\"}"));
        long second = write(postAs("/api/reports", reporterToken,
                "{\"postId\":" + postId + ",\"reason\":\"Segunda denuncia de prueba\"}")).path("id").asLong();
        write(postAs("/api/reports/" + second + "/resolve", admin, "{\"note\":\"Revisada\"}"));
        long third = write(postAs("/api/reports", reporterToken,
                "{\"postId\":" + postId + ",\"reason\":\"Tercera denuncia de prueba\"}")).path("id").asLong();
        write(postAs("/api/reports/bulk", admin,
                "{\"ids\":[" + third + "],\"action\":\"DISMISS\",\"note\":\"cierre por lote\"}"));
    }

    private void sanctionWrites(String admin, String member, String memberToken, String reporter) throws Exception {
        write(postAs("/api/moderation/users/" + member + "/warn", admin,
                "{\"reason\":\"Aviso de prueba sobre PostgreSQL\",\"points\":1}"));
        long noteId = write(postAs("/api/moderation/users/" + member + "/notes", admin,
                "{\"note\":\"Nota interna de prueba.\"}")).path("id").asLong();
        write(deleteAs("/api/moderation/notes/" + noteId, admin));
        write(postAs("/api/moderation/users/" + member + "/mute", admin,
                "{\"hours\":1,\"reason\":\"silencio breve\"}"));
        write(postAs("/api/moderation/users/" + member + "/unmute", admin, "{}"));
        write(postAs("/api/moderation/users/" + member + "/isolate", admin,
                "{\"target\":\"" + reporter + "\",\"reason\":\"Tensión entre ambas\"}"));
        write(deleteAs("/api/moderation/users/" + member + "/isolate/" + reporter, admin));
        write(putAs("/api/moderation/users/" + member + "/role", admin, "{\"role\":\"STAFF\"}"));
        write(putAs("/api/moderation/users/" + member + "/role", admin, "{\"role\":\"MEMBER\"}"));

        write(postAs("/api/moderation/users/" + member + "/ban", admin,
                "{\"reason\":\"Sanción temporal de prueba\",\"durationSeconds\":3600}"));
        long appealId = write(postAs("/api/appeals", memberToken,
                "{\"message\":\"Apelo la sanción de prueba; revisad mis mensajes, por favor.\"}")).path("id").asLong();
        write(postAs("/api/moderation/appeals/" + appealId + "/assign", admin, "{\"assignee\":\"admin\"}"));
        write(postAs("/api/moderation/appeals/" + appealId + "/resolve", admin,
                "{\"accept\":false,\"note\":\"Se mantiene durante la prueba\"}"));
        write(postAs("/api/moderation/users/" + member + "/unban", admin, null));
        write(postAs("/api/moderation/users/" + member + "/ban", admin, "{\"reason\":\"Segunda sanción de prueba\"}"));
        JsonNode bans = jsonOf(getAs("/api/moderation/bans", admin));
        long banId = activeBanOf(bans, member);
        write(postAs("/api/moderation/bans/" + banId + "/lift", admin, "{\"note\":\"Levantada desde el smoke\"}"));
    }

    private void contentModerationWrites(String admin, String memberToken, long threadId, long postId)
            throws Exception {
        write(postAs("/api/posts/" + postId + "/pin", admin, null));
        write(postAs("/api/posts/" + postId + "/spam", admin, null));
        write(postAs("/api/threads/" + threadId + "/moderate", admin, "{\"sticky\":true,\"locked\":false}"));
        write(postAs("/api/threads/" + threadId + "/move", admin, "{\"categorySlug\":\"creatividad\"}"));
        write(postAs("/api/threads/" + threadId + "/rename", admin, "{\"title\":\"Hilo retitulado por el smoke\"}"));
        // The restore finds the messages by the exact instant of the deletion: the
        // engine must give back the same timestamp it was handed (S-70).
        write(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Respuesta que debe volver con el hilo cuando se restaure.\"}"));
        int before = visiblePosts(threadId, admin);
        write(deleteAs("/api/threads/" + threadId, admin));
        write(postAs("/api/threads/" + threadId + "/restore", admin, null));
        int after = visiblePosts(threadId, admin);
        if (after != before) {
            failures.add("restore del hilo " + threadId + ": " + before + " mensajes antes, " + after
                    + " después (deleted_at no casó en el motor)");
        }

        long filterId = write(postAs("/api/admin/word-filters", admin,
                "{\"pattern\":\"zarandajapostgres\",\"action\":\"QUARANTINE\"}")).path("id").asLong();
        JsonNode held = write(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Respuesta con zarandajapostgres dentro, para la cuarentena.\"}"));
        long heldId = held.path("id").asLong();
        write(postAs("/api/moderation/quarantine/" + heldId + "/approve", admin, null));
        JsonNode second = write(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Otra con zarandajapostgres dentro, esta se rechaza.\"}"));
        write(postAs("/api/moderation/quarantine/" + second.path("id").asLong() + "/reject", admin, null));
        write(deleteAs("/api/admin/word-filters/" + filterId, admin));
    }

    // ---- Staff: the crisis path ----

    private void safetyWrites(String admin, String memberToken, long threadId) throws Exception {
        long termId = write(postAs("/api/admin/safety-terms", admin,
                "{\"pattern\":\"frase de humo postgres\",\"severity\":\"MEDIUM\"}")).path("id").asLong();
        write(postAs("/api/threads/" + threadId + "/posts", memberToken,
                "{\"content\":\"Hoy escribo la frase de humo postgres para que salte la señal.\"}"));
        JsonNode queue = jsonOf(getAs("/api/moderation/safety?status=OPEN", admin));
        String key = queue.path("items").path(0).path("key").asText();
        assertThat(key).as("la señal de seguridad llegó a la cola sobre PostgreSQL").isNotEmpty();
        write(postAs("/api/moderation/safety/" + key + "/review", admin,
                "{\"outcome\":\"SUPPORT_OFFERED\",\"note\":\"Mensaje privado con los recursos de ayuda.\"}"));
        write(putAs("/api/admin/safety-terms/" + termId + "/enabled", admin, "{\"enabled\":false}"));
        write(deleteAs("/api/admin/safety-terms/" + termId, admin));
    }

    // ---- Administrator: groups, forums, resources, events ----

    private void structureWrites(String admin, String stamp) throws Exception {
        String groupSlug = write(postAs("/api/categories", admin,
                "{\"name\":\"Grupo humo " + stamp + "\",\"description\":\"Grupo creado por el smoke.\"}"))
                .path("slug").asText();
        write(putAs("/api/categories/" + groupSlug, admin, "{\"description\":\"Grupo renombrado por el smoke.\"}"));
        String forumSlug = write(postAs("/api/categories/" + groupSlug + "/forums", admin,
                "{\"name\":\"Foro humo " + stamp + "\",\"description\":\"Foro creado por el smoke.\"}"))
                .path("slug").asText();
        write(putAs("/api/categories/" + forumSlug, admin, "{\"name\":\"Foro humo " + stamp + " editado\"}"));
    }

    private void publicationWrites(String admin, String stamp) throws Exception {
        String resourceKey = write(postAs("/api/categories/guias/resources", admin, """
                {"title":"Recurso de humo %s","summary":"Resumen del recurso.",
                 "body":"Cuerpo del recurso publicado sobre PostgreSQL.","externalUrl":"https://www.example.org/r"}
                """.formatted(stamp))).path("publicKey").asText();
        write(putAs("/api/categories/guias/resources/" + resourceKey, admin, """
                {"title":"Recurso de humo %s editado","summary":"Resumen revisado.","body":"Cuerpo revisado."}
                """.formatted(stamp)));
        write(deleteAs("/api/categories/guias/resources/" + resourceKey, admin));
        String eventKey = write(postAs("/api/events", admin, """
                {"title":"Encuentro de humo %s","description":"Encuentro creado por el smoke.",
                 "startsAt":"2031-03-01T18:00:00Z","endsAt":"2031-03-01T19:00:00Z","location":"Sala común"}
                """.formatted(stamp))).path("publicKey").asText();
        write(putAs("/api/events/" + eventKey, admin, """
                {"title":"Encuentro de humo %s movido","description":"Cambia la hora.",
                 "startsAt":"2031-03-02T18:00:00Z","cancelled":false}
                """.formatted(stamp)));
        write(deleteAs("/api/events/" + eventKey, admin));
    }

    // ---- Administrator: tags ----

    private void vocabularyWrites(String admin, String stamp) throws Exception {
        String ownerToken = login(registerNamed("pg_etiquetas"), PASSWORD);
        String source = "humo-origen-" + stamp;
        String target = "humo-destino-" + stamp;
        write(postAs("/api/categories/off-topic/threads", ownerToken,
                "{\"title\":\"Hilo con etiquetas de humo\",\"content\":\"Dos etiquetas nuevas para fusionar.\","
                        + "\"tags\":[\"" + source + "\",\"" + target + "\"]}"));
        write(putAs("/api/tags/" + target, admin, "{\"title\":\"Destino del humo " + stamp + "\"}"));
        write(postAs("/api/admin/tags/" + target + "/aliases", admin, "{\"alias\":\"humo-alias-" + stamp + "\"}"));
        write(deleteAs("/api/admin/tags/" + target + "/aliases/humo-alias-" + stamp, admin));
        write(postAs("/api/admin/tags/" + source + "/merge", admin, "{\"target\":\"" + target + "\"}"));
        searchIndexWrites(admin, stamp);
    }

    /**
     * The search index on the production engine (ADR 0025): its PostgreSQL
     * upserts and window count, the listener behind a write, and the full
     * rebuild the operator can ask for.
     */
    private void searchIndexWrites(String admin, String stamp) throws Exception {
        String word = "alhucema" + stamp;
        long threadId = write(postAs("/api/categories/off-topic/threads", admin,
                "{\"title\":\"Hilo indexado con " + word + "\",\"content\":\"Cuerpo con la palabra " + word
                        + " para el índice.\"}")).path("id").asLong();
        JsonNode found = write(getAs("/api/search?q=" + word, admin));
        if (found.path("threads").path("totalElements").asLong() != 1
                || found.path("posts").path("totalElements").asLong() != 1) {
            failures.add("GET /api/search?q=" + word + " -> hilo " + threadId + " no indexado: " + found);
        }
        JsonNode report = write(postAs("/api/admin/search/reindex", admin, null));
        if (report.path("threads").asLong() < 1 || report.path("posts").asLong() < 1) {
            failures.add("POST /api/admin/search/reindex -> informe vacío: " + report);
        }
        JsonNode again = write(getAs("/api/search?q=" + word + "&order=newest", admin));
        if (again.path("threads").path("items").path(0).path("id").asLong() != threadId) {
            failures.add("GET /api/search tras reconstruir -> hilo " + threadId + " ausente: " + again);
        }
    }

    // ---- Administrator: access, permissions, accounts ----

    private void accessWrites(String admin) throws Exception {
        String code = write(postAs("/api/admin/invites", admin, "{\"note\":\"Invitación de humo\",\"validDays\":7}"))
                .path("code").asText();
        write(deleteAs("/api/admin/invites/" + code, admin));
        JsonNode site = jsonOf(getAs("/api/site", admin));
        // The same configuration written back: the board must look the same after the smoke.
        com.fasterxml.jackson.databind.node.ObjectNode same = objectMapper.createObjectNode();
        same.put("siteName", site.path("siteName").asText());
        same.put("tagline", site.path("tagline").asText());
        same.put("registrationOpen", site.path("registrationOpen").asBoolean(true));
        same.put("rulesText", site.path("rulesText").asText());
        same.put("accessMode", "PUBLIC");
        write(putAs("/api/admin/site", admin, same.toString()));
        String staffer = registerNamed("pg_permisos");
        write(putAs("/api/moderation/users/" + staffer + "/role", admin, "{\"role\":\"STAFF\"}"));
        write(putAs("/api/admin/users/" + staffer + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":false}]}"));
        write(putAs("/api/admin/users/" + staffer + "/permissions", admin,
                "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":true}]}"));
        write(putAs("/api/moderation/users/" + staffer + "/role", admin, "{\"role\":\"MEMBER\"}"));
        String gone = registerNamed("pg_borrada");
        write(deleteAs("/api/admin/users/" + gone, admin));
    }

    // ---- Ledger ----

    /**
     * Records one write: a 2xx is a step done; anything else goes to the ledger
     * with the body, so the failure message says what the API answered. Returns
     * the parsed body (empty on failure) so the story can go on with the ids.
     */
    /**
     * The weekly digest on the production engine (ADR 0024): the row, its two
     * links and the scheduler's query ({@code nulls first}, the native lookup of
     * a deleted row) are the parts PostgreSQL could read differently from H2.
     */
    private void digestWrites(String token) throws Exception {
        write(getAs("/api/digest", token));
        write(postAs("/api/digest", token, null));
        String address = jsonOf(getAs("/api/auth/me", token)).path("email").asText();
        String confirmation = mailbox.sentTo(address).get(0).text();
        String confirmToken = confirmation.substring(confirmation.indexOf("token=") + "token=".length())
                .split("\\s")[0];
        write(postAs("/api/digest/confirm", null, "{\"token\":\"" + confirmToken + "\"}"));
        write(postAs("/api/admin/digest/run", login("admin", "Serenidad2026"), null));
        write(deleteAs("/api/digest", token));
        // Asking again revives the deleted row instead of tripping the unique constraint.
        write(postAs("/api/digest", token, null));
        write(deleteAs("/api/digest", token));
    }

    // ---- Account security: step-up, TOTP, passkeys, recovery, trail ----

    /** Re-authentication, a step-up export and closing the other sessions; returns the surviving token. */
    private String stepUpWrites(String token) throws Exception {
        String proven = write(postAs("/api/auth/reauth", token, "{\"password\":\"" + PASSWORD + "\"}"))
                .path("token").asText();
        write(getAs("/api/members/me/export", proven));
        login(jsonOf(getAs("/api/auth/me", proven)).path("username").asText(), PASSWORD); // a second device
        return write(postAs("/api/auth/logout-others", proven, "{}")).path("token").asText();
    }

    private void secondFactorWrites(String token) throws Exception {
        String secret = write(postAs("/api/auth/2fa/setup", token, null)).path("secret").asText();
        write(postAs("/api/auth/2fa/enable", token, "{\"code\":\"" + totpCode(secret) + "\"}"));
        write(postAs("/api/auth/2fa/disable", token, "{\"code\":\"" + totpCode(secret) + "\"}"));
    }

    private void passkeyWrites(String token) throws Exception {
        com.serenity.forum.auth.FakeAuthenticator authenticator = new com.serenity.forum.auth.FakeAuthenticator();
        JsonNode options = write(postAs("/api/auth/passkeys/options", token, "{}"));
        String rpId = options.path("rp").path("id").asText();
        long keyId = write(postAs("/api/auth/passkeys", token, authenticator.registrationBody("Portátil", rpId,
                options.path("challenge").asText(), "http://localhost:4200"))).path("id").asLong();
        JsonNode request = write(postAs("/api/auth/reauth/passkey/options", token, null));
        write(postAs("/api/auth/reauth/passkey", token,
                authenticator.assertionBody("-", rpId, request.path("challenge").asText(), "http://localhost:4200")));
        // Retiring a key asks for the password again (a body on DELETE).
        write(mockMvc.perform(withToken(delete("/api/auth/passkeys/" + keyId)
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"" + PASSWORD + "\"}"), token)));
    }

    private void recoveryWrites(String username) throws Exception {
        String address = jsonOf(getAs("/api/auth/me", login(username, PASSWORD))).path("email").asText();
        mailbox.clear();
        write(postAs("/api/auth/password-reset", null, "{\"identifier\":\"" + username + "\"}"));
        // The reset mail leaves on a background thread (uniform timing of the 202).
        String mail = "";
        for (int i = 0; i < 200 && mail.isEmpty(); i++) {
            Thread.sleep(10);
            mail = mailbox.sentTo(address).isEmpty() ? "" : mailbox.sentTo(address).get(0).text();
        }
        String resetToken = mail.substring(mail.indexOf("token=") + "token=".length()).split("\\s")[0];
        write(postAs("/api/auth/password-reset/confirm", null,
                "{\"token\":\"" + resetToken + "\",\"password\":\"ClaveNueva98765\"}"));
        login(username, "ClaveNueva98765");
        steps++;
    }

    private void trailWrites() throws Exception {
        String admin = login("admin", "Serenidad2026");
        write(getAs("/api/admin/audit/export?limit=5", admin));
        write(getAs("/api/admin/audit?page=0&size=5", admin));
        MvcResult report = mockMvc.perform(post("/api/csp-report").contentType("application/csp-report")
                .content("{\"csp-report\":{\"document-uri\":\"http://foro/\",\"violated-directive\":"
                        + "\"script-src 'self'\",\"blocked-uri\":\"https://malo.example/x.js\"}}"))
                .andReturn();
        steps++;
        if (report.getResponse().getStatus() != 204) {
            failures.add("POST /api/csp-report → " + report.getResponse().getStatus());
        }
    }

    private String totpCode(String secret) {
        return com.serenity.forum.security.TotpCodes.now(totp, secret);
    }

    private int visiblePosts(long threadId, String token) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items").size();
    }

    private JsonNode write(ResultActions actions) throws Exception {
        MvcResult result = actions.andReturn();
        steps++;
        int status = result.getResponse().getStatus();
        String body = result.getResponse().getContentAsString();
        if (status < 200 || status >= 300) {
            failures.add(result.getRequest().getMethod() + " " + result.getRequest().getRequestURI()
                    + " → " + status + " " + body);
        }
        if (body.isBlank()) {
            return objectMapper.createObjectNode();
        }
        try {
            return objectMapper.readTree(body);
        } catch (java.io.IOException unparsable) {
            return objectMapper.createObjectNode();
        }
    }

    private static long activeBanOf(JsonNode bans, String username) {
        JsonNode items = bans.has("items") ? bans.path("items") : bans;
        for (JsonNode ban : items) {
            if (username.equals(ban.path("username").asText()) && ban.path("liftedAt").isNull()) {
                return ban.path("id").asLong();
            }
        }
        return 0;
    }
}
