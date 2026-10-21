package com.serenity.forum.mail;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The weekly digest end to end (ADR 0024): asked from Settings, confirmed from
 * the mail, composed from what the member watches, delivered with its
 * unsubscribe link, and cancelled from that link without a session.
 */
class EmailDigestFlowTest extends BaseIntegrationTest {

    private static final Pattern TOKEN = Pattern.compile("token=([A-Za-z0-9_\\-.]+)");

    @Autowired
    private MailRecorder outbox;

    @Autowired
    private EmailDigestScheduler scheduler;

    @BeforeEach
    void cleanOutbox() {
        outbox.refuse(false);
        outbox.clear();
    }

    @Test
    void doubleOptInThenDigestThenOneClickUnsubscribe() throws Exception {
        String token = register("digest");
        String username = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        String address = username + "@test.local";

        getAs("/api/digest", token).andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true))
                .andExpect(jsonPath("$.status").value("off"));

        // Asking mails a confirmation and leaves the row pending: no digest yet.
        postAs("/api/digest", token, null).andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.email").value(username.charAt(0) + "***@test.local"));
        assertThat(outbox.sentTo(address)).hasSize(1);
        OutboundMessage confirmation = outbox.sentTo(address).get(0);
        assertThat(confirmation.subject()).startsWith("Confirma tu resumen semanal");
        assertThat(confirmation.unsubscribeUrl()).isNull();
        assertThat(confirmation.text()).contains("/correo/confirmar?token=");
        assertThat(scheduler.run().sent()).isZero();

        // Something to tell: a watched thread gets a reply, a watched tag gets a thread.
        String other = register("vecino");
        long watched = createThread(other, "ansiedad", "Hilo vigilado por correo",
                "Un hilo que alguien vigila para su resumen semanal.");
        postAs("/api/threads/" + watched + "/watch", token, null).andExpect(status().isOk());
        postAs("/api/threads/" + watched + "/posts", other,
                "{\"content\":\"Una respuesta nueva en el hilo vigilado.\"}").andExpect(status().isCreated());
        long tagged = jsonOf(postAs("/api/categories/bienestar/threads", other, """
                {"title":"Hilo nuevo con etiqueta vigilada","content":"Abierto esta semana con la etiqueta.",
                 "tags":["resumen-correo"]}
                """)).path("id").asLong();
        postAs("/api/tags/resumen-correo/watch", token, "{}").andExpect(status().isOk());

        // The link from the mail confirms, without a session.
        String confirmToken = tokenIn(confirmation.text());
        postAs("/api/digest/confirm", null, "{\"token\":\"" + confirmToken + "\"}")
                .andExpect(status().isNoContent());
        getAs("/api/digest", token).andExpect(jsonPath("$.status").value("active"));
        // A second click is harmless.
        postAs("/api/digest/confirm", null, "{\"token\":\"" + confirmToken + "\"}")
                .andExpect(status().isNoContent());

        DigestRunReportDto report = scheduler.run();
        assertThat(report.sent()).isGreaterThanOrEqualTo(1);
        assertThat(outbox.sentTo(address)).hasSize(2);
        OutboundMessage digest = outbox.sentTo(address).get(1);
        assertThat(digest.subject()).startsWith("Tu resumen semanal de");
        assertThat(digest.text())
                .contains("HILOS QUE SIGUES CON ACTIVIDAD", "Hilo vigilado por correo (1 respuesta nueva)",
                        "/t/" + watched, "NUEVOS HILOS EN LAS ETIQUETAS QUE SIGUES",
                        "Hilo nuevo con etiqueta vigilada", "/t/" + tagged, "/correo/baja?token=")
                .doesNotContain("Una respuesta nueva en el hilo vigilado.");
        assertThat(digest.unsubscribeUrl()).contains("/correo/baja?token=");
        getAs("/api/digest", token).andExpect(jsonPath("$.lastSentAt").isNotEmpty());

        // Within six days a second run mails nobody again.
        assertThat(scheduler.run().sent()).isZero();
        assertThat(outbox.sentTo(address)).hasSize(2);

        // The link at the bottom works without a session and is idempotent.
        String unsubscribeToken = tokenIn(digest.unsubscribeUrl());
        postAs("/api/digest/unsubscribe", null, "{\"token\":\"" + unsubscribeToken + "\"}")
                .andExpect(status().isNoContent());
        postAs("/api/digest/unsubscribe", null, "{\"token\":\"" + unsubscribeToken + "\"}")
                .andExpect(status().isNoContent());
        getAs("/api/digest", token).andExpect(jsonPath("$.status").value("off"));
        assertThat(auditTrail.findAll()).extracting("action")
                .contains("digest_requested", "digest_confirmed", "digest_unsubscribed");
    }

    @Test
    void confirmationTokenCannotUnsubscribeAndGarbageIsRejected() throws Exception {
        String token = register("cruzado");
        String username = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        postAs("/api/digest", token, null).andExpect(status().isAccepted());
        String confirmToken = tokenIn(outbox.sentTo(username + "@test.local").get(0).text());

        postAs("/api/digest/unsubscribe", null, "{\"token\":\"" + confirmToken + "\"}")
                .andExpect(status().isBadRequest());
        postAs("/api/digest/confirm", null, "{\"token\":\"no-es-un-token\"}").andExpect(status().isBadRequest());
        postAs("/api/digest/confirm", null, "{\"token\":\"\"}").andExpect(status().isBadRequest());
        getAs("/api/digest", token).andExpect(jsonPath("$.status").value("pending"));

        // Opt-out from Settings also works while pending, and the stale link is then useless.
        deleteAs("/api/digest", token).andExpect(status().isNoContent());
        postAs("/api/digest/confirm", null, "{\"token\":\"" + confirmToken + "\"}")
                .andExpect(status().isBadRequest());
        getAs("/api/digest", token).andExpect(jsonPath("$.status").value("off"));
    }

    @Test
    void relayFailureLeavesNothingPendingAndResubscribeRevivesTheRow() throws Exception {
        String token = register("rele");
        outbox.refuse(true);
        postAs("/api/digest", token, null).andExpect(status().isServiceUnavailable());
        getAs("/api/digest", token).andExpect(jsonPath("$.status").value("off"));

        outbox.refuse(false);
        postAs("/api/digest", token, null).andExpect(status().isAccepted());
        deleteAs("/api/digest", token).andExpect(status().isNoContent());
        postAs("/api/digest", token, null).andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("pending"));
        // The fourth request of the hour trips the budget.
        postAs("/api/digest", token, null).andExpect(status().isTooManyRequests());
    }

    @Test
    void emptyDigestIsSkippedAndAdminCanRunByHand() throws Exception {
        String token = register("callado");
        String username = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        postAs("/api/digest", token, null).andExpect(status().isAccepted());
        String confirmToken = tokenIn(outbox.sentTo(username + "@test.local").get(0).text());
        postAs("/api/digest/confirm", null, "{\"token\":\"" + confirmToken + "\"}")
                .andExpect(status().isNoContent());

        // A member is told nothing (not even an empty mail) when nothing happened.
        String admin = login("admin", "Serenidad2026");
        JsonNode report = jsonOf(postAs("/api/admin/digest/run", admin, null).andExpect(status().isOk()));
        assertThat(report.path("candidates").asInt()).isGreaterThanOrEqualTo(1);
        // Whether this particular recipient got a mail depends on what the rest of
        // the suite posted this week; what must hold is that nothing left empty.
        outbox.sentTo(username + "@test.local").stream().skip(1)
                .forEach(message -> assertThat(message.text()).contains("/t/"));

        postAs("/api/admin/digest/run", token, null).andExpect(status().isForbidden());
    }

    @Test
    void mailsFollowTheLanguageSavedInTheAccount() throws Exception {
        String token = register("anglofono");
        String username = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        String address = username + "@test.local";
        putAs("/api/members/me/settings", token, "{\"lang\":\"en\"}").andExpect(status().isOk());

        postAs("/api/digest", token, null).andExpect(status().isAccepted());
        OutboundMessage confirmation = outbox.sentTo(address).get(0);
        assertThat(confirmation.subject()).startsWith("Confirm your weekly digest of");
        assertThat(confirmation.text()).startsWith("Hi " + username + ",")
                .contains("To confirm it, open this link", "/correo/confirmar?token=")
                .doesNotContain("Para confirmarlo");
        postAs("/api/digest/confirm", null, "{\"token\":\"" + tokenIn(confirmation.text()) + "\"}")
                .andExpect(status().isNoContent());

        String other = register("vecina");
        long watched = createThread(other, "ansiedad", "Hilo vigilado en ingles",
                "Un hilo que alguien vigila y lee en otro idioma.");
        postAs("/api/threads/" + watched + "/watch", token, null).andExpect(status().isOk());
        for (int i = 0; i < 2; i++) {
            postAs("/api/threads/" + watched + "/posts", other,
                    "{\"content\":\"Respuesta numero " + i + " en el hilo vigilado.\"}")
                    .andExpect(status().isCreated());
        }

        assertThat(scheduler.run().sent()).isGreaterThanOrEqualTo(1);
        OutboundMessage digest = outbox.sentTo(address).get(1);
        assertThat(digest.subject()).startsWith("Your weekly digest of");
        assertThat(digest.text())
                .contains("This is your weekly digest of", "THREADS YOU FOLLOW WITH ACTIVITY",
                        "Hilo vigilado en ingles (2 new replies)", "Unsubscribe with one click: ")
                .doesNotContain("respuestas nuevas", "HILOS QUE SIGUES");
    }

    private static String tokenIn(String text) {
        Matcher matcher = TOKEN.matcher(text);
        assertThat(matcher.find()).as("token en %s", text).isTrue();
        return matcher.group(1);
    }
}
