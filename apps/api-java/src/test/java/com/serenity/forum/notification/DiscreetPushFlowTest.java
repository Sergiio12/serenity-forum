package com.serenity.forum.notification;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * What a push notification says on a device (S-106). A lock screen shows the
 * body to whoever is looking, so the words of a private message, a wall post
 * or the reason of a warning stay inside the session; social notices made of
 * usernames and public titles travel as they are.
 */
class DiscreetPushFlowTest extends BaseIntegrationTest {

    @MockitoSpyBean
    private PushDeliveryService pushDelivery;

    @Test
    @DisplayName("a private message, a wall post and a warning push who and what kind, never the words")
    void sensitiveNoticesArePushedWithoutTheirWords() throws Exception {
        String author = registerNamed("discreta");
        String authorToken = login(author, "Serenidad123");
        String friend = registerNamed("amiga");
        String friendToken = login(friend, "Serenidad123");
        String admin = login("admin", "Serenidad2026");

        Mockito.clearInvocations(pushDelivery);
        JsonNode conversation = jsonOf(postAs("/api/conversations", friendToken, """
                {"title":"Recaída de esta semana","recipients":["%s"],
                 "message":"Anoche volví a pensar en hacerme daño y no se lo he contado a nadie."}"""
                .formatted(author)).andExpect(status().isCreated()));
        List<PushDeliveryService.Payload> pushed = pushedTo(author);
        assertThat(pushed).hasSize(1);
        assertThat(pushed.get(0).url()).isEqualTo("/mensajes/" + conversation.path("id").asLong());
        assertThat(pushed.get(0).body()).isEqualTo(friend + " te ha enviado un mensaje privado.")
                .doesNotContain("hacerme daño").doesNotContain("Recaída");
        // The bell inside the session keeps the excerpt.
        JsonNode inbox = jsonOf(getAs("/api/notifications", authorToken));
        assertThat(inbox.path("items").get(0).path("message").asText()).contains("hacerme daño");

        Mockito.clearInvocations(pushDelivery);
        postAs("/api/members/" + author + "/wall", friendToken,
                "{\"body\":\"Te vi muy baja en el grupo, ¿hablamos?\"}").andExpect(status().isCreated());
        assertThat(pushedTo(author).get(0).url()).isEqualTo("/miembros/" + author);
        assertThat(pushedTo(author).get(0).body()).isEqualTo(friend + " ha escrito en tu perfil.")
                .doesNotContain("muy baja");

        Mockito.clearInvocations(pushDelivery);
        postAs("/api/moderation/users/" + author + "/warn", admin,
                "{\"reason\":\"motivo reservado del equipo\",\"points\":1}").andExpect(status().isOk());
        JsonNode warning = jsonOf(getAs("/api/notifications", authorToken)).path("items").get(0);
        assertThat(pushedTo(author).get(0).url()).isEqualTo("/notificaciones/" + warning.path("id").asLong());
        assertThat(pushedTo(author).get(0).body()).isEqualTo("Tienes una notificación nueva.")
                .doesNotContain("reservado");
    }

    @Test
    @DisplayName("a reply keeps its public title on the device")
    void socialNoticesTravelAsTheyAre() throws Exception {
        String author = registerNamed("abierta");
        String authorToken = login(author, "Serenidad123");
        String replier = registerNamed("vecina");
        long threadId = createThread(authorToken, "ansiedad", "Hilo con título público",
                "Un hilo cualquiera para medir lo que llega al móvil.");

        Mockito.clearInvocations(pushDelivery);
        JsonNode reply = jsonOf(postAs("/api/threads/" + threadId + "/posts", login(replier, "Serenidad123"),
                "{\"content\":\"Una respuesta corriente.\"}").andExpect(status().isCreated()));
        assertThat(pushedTo(author).get(0).url())
                .isEqualTo("/t/" + threadId + "#post-" + reply.path("id").asLong());
        assertThat(pushedTo(author).get(0).body()).contains(replier).contains("Hilo con título público");
    }

    @Test
    @DisplayName("a comment on somebody else's wall pushes the actual wall, not the author's profile")
    void wallReplyOpensTheWallsOwner() throws Exception {
        String owner = registerNamed("duena");
        String author = registerNamed("escritora");
        String commenter = registerNamed("comentarista");
        JsonNode post = jsonOf(postAs("/api/members/" + owner + "/wall", login(author, "Serenidad123"),
                "{\"body\":\"Una nota en otro muro.\"}").andExpect(status().isCreated()));

        Mockito.clearInvocations(pushDelivery);
        postAs("/api/profile-posts/" + post.path("id").asLong() + "/comments", login(commenter, "Serenidad123"),
                "{\"body\":\"Un comentario en el muro.\"}").andExpect(status().isCreated());
        assertThat(pushedTo(author)).hasSize(1);
        assertThat(pushedTo(author).get(0).url()).isEqualTo("/miembros/" + owner);
    }

    private List<PushDeliveryService.Payload> pushedTo(String username) {
        ArgumentCaptor<PushDeliveryService.Payload> payloads =
                ArgumentCaptor.forClass(PushDeliveryService.Payload.class);
        Mockito.verify(pushDelivery, Mockito.atLeast(0)).enqueue(ArgumentMatchers.eq(username), payloads.capture());
        return payloads.getAllValues();
    }
}
