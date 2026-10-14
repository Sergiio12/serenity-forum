package com.serenity.forum.notification;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A notification is stored as template plus arguments (ADR 0030) and rendered
 * in the reader's language: the bell follows {@code Accept-Language}, the live
 * stream and the push follow the account language, rows from before the
 * templates keep their Spanish, and the public feeds follow the request too.
 */
class NotificationLanguageFlowTest extends BaseIntegrationTest {

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private NotificationService notificationService;

    @MockitoSpyBean
    private NotificationStreamService stream;

    @Test
    @DisplayName("the bell says the same event in Spanish or English depending on the request")
    void theBellFollowsTheRequestLanguage() throws Exception {
        String author = registerNamed("autoridioma");
        String authorToken = login(author, "Password123");
        long threadId = createThread(authorToken, "habitos", "Hilo con reaccion traducida",
                "Contenido que recibira una reaccion");
        long postId = firstPostId(threadId);
        String reactor = registerNamed("reactoridioma");
        String reactorToken = login(reactor, "Password123");
        postAs("/api/posts/" + postId + "/react", reactorToken, "{\"type\":\"LOVE\"}").andExpect(status().isOk());

        JsonNode spanish = jsonOf(getAs("/api/notifications", authorToken)).path("items").get(0);
        assertThat(spanish.path("message").asText())
                .isEqualTo(reactor + " reaccionó con «Me encanta» a tu mensaje en «Hilo con reaccion traducida».");

        JsonNode english = jsonOf(mockMvc.perform(withToken(get("/api/notifications"), authorToken)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "en-GB,en;q=0.8"))).path("items").get(0);
        assertThat(english.path("message").asText())
                .isEqualTo(reactor + " reacted with “Love” to your message in “Hilo con reaccion traducida”.");

        // The row keeps the Spanish rendering, the template and the arguments apart.
        Notification stored = notificationRepository.findById(english.path("id").asLong()).orElseThrow();
        assertThat(stored.getTemplate()).isEqualTo("{0} reaccionó con «{1}» a tu mensaje en «{2}».");
        assertThat(stored.getArgs()).isEqualTo("[\"" + reactor + "\",{\"key\":\"Me encanta\"},"
                + "\"Hilo con reaccion traducida\"]");
        assertThat(stored.getMessage()).isEqualTo(spanish.path("message").asText());
    }

    @Test
    @DisplayName("a row from before the templates is served as it was stored, in any language")
    void aLegacyRowKeepsItsStoredText() throws Exception {
        String member = registerNamed("legado");
        String token = login(member, "Password123");
        ForumUser recipient = userRepository.findByUsername(member).orElseThrow();
        Notification legacy = new Notification();
        legacy.setRecipient(recipient);
        legacy.setType(NotificationType.SANCTION_LIFTED);
        legacy.setMessage("Tu silencio ha sido levantado.");
        notificationRepository.save(legacy);

        JsonNode english = jsonOf(mockMvc.perform(withToken(get("/api/notifications"), token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "en"))).path("items").get(0);
        assertThat(english.path("message").asText()).isEqualTo("Tu silencio ha sido levantado.");
    }

    @Test
    @DisplayName("the live event and the push speak the account language, with no request to follow")
    void theLiveStreamFollowsTheAccountLanguage() throws Exception {
        String followed = registerNamed("seguidoen");
        String followedToken = login(followed, "Password123");
        putAs("/api/members/me/settings", followedToken, "{\"lang\":\"en\"}").andExpect(status().isOk());
        String follower = registerNamed("seguidores");
        String followerToken = login(follower, "Password123");
        stream.subscribe(followed);

        postAs("/api/members/" + followed + "/follow", followerToken, null).andExpect(status().isCreated());

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> payload = ArgumentCaptor.forClass(Map.class);
        verify(stream, atLeastOnce()).push(eq(followed), eq("notification"), payload.capture());
        assertThat(payload.getValue().get("message")).isEqualTo(follower + " now follows you.");
        // The bell of a Spanish request still reads it in Spanish: the row is not frozen in one language.
        JsonNode spanish = jsonOf(getAs("/api/notifications", followedToken)).path("items").get(0);
        assertThat(spanish.path("message").asText()).isEqualTo(follower + " ahora te sigue.");
    }

    @Test
    @DisplayName("arguments that do not fit the column leave the template out and keep the Spanish text")
    void overlongArgumentsFallBackToTheStoredSpanish() throws Exception {
        String member = registerNamed("largo");
        String token = login(member, "Password123");
        ForumUser recipient = userRepository.findByUsername(member).orElseThrow();
        ForumUser actor = userRepository.findByUsername("nube_tinta").orElseThrow();
        String excerpt = "x".repeat(700);

        notificationService.notify(recipient, actor, NotificationType.PROFILE_POST, null, null,
                Notice.of("{0} ha escrito en tu perfil: {1}", actor.getUsername(), excerpt));

        JsonNode english = jsonOf(mockMvc.perform(withToken(get("/api/notifications"), token)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "en"))).path("items").get(0);
        assertThat(english.path("message").asText()).startsWith("nube_tinta ha escrito en tu perfil: xxx");
        Notification stored = notificationRepository.findById(english.path("id").asLong()).orElseThrow();
        assertThat(stored.getTemplate()).isNull();
        assertThat(stored.getMessage()).hasSize(300);
    }

    @Test
    @DisplayName("the RSS and ICS feeds translate their fixed texts and declare they vary on the language")
    void theFeedsFollowTheRequestLanguage() throws Exception {
        String spanish = mockMvc.perform(get("/api/feed/rss.xml"))
                .andExpect(status().isOk())
                .andExpect(header().stringValues(HttpHeaders.VARY, hasItem(HttpHeaders.ACCEPT_LANGUAGE)))
                .andReturn().getResponse().getContentAsString();
        assertThat(spanish).contains("<title>Serenity — Foro de salud mental</title>")
                .contains("<language>es</language>").contains("Abierto por ");

        String english = mockMvc.perform(get("/api/feed/rss.xml").header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(english).contains("<title>Serenity — Mental health forum</title>")
                .contains("<language>en</language>").contains("Opened by ").doesNotContain("Abierto por ");

        String calendar = mockMvc.perform(get("/api/events/calendar.ics").header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(status().isOk())
                .andExpect(header().stringValues(HttpHeaders.VARY, hasItem(HttpHeaders.ACCEPT_LANGUAGE)))
                .andReturn().getResponse().getContentAsString();
        assertThat(calendar).contains("X-WR-CALNAME:Community calendar — Serenity");
    }

    private long firstPostId(long threadId) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, null)).path("posts").path("items").get(0).path("id").asLong();
    }
}
