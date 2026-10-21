package com.serenity.forum.settings;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.notification.NotificationStreamService;
import com.serenity.forum.notification.PushDeliveryService;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The wellbeing pause: a member asks for quiet for a few days. Social
 * notifications keep arriving to the inbox but nothing is pushed live; safety
 * notices still are; ending the pause restores everything and deletes nothing.
 */
class WellbeingPauseFlowTest extends BaseIntegrationTest {

    @MockitoSpyBean
    private PushDeliveryService pushDelivery;

    @MockitoSpyBean
    private NotificationStreamService stream;

    @Test
    void aPauseKeepsSocialNotificationsButDoesNotPushThemAndSafetyNoticesStillArrive() throws Exception {
        String author = registerNamed("quiet");
        String authorToken = login(author, "Serenidad123");
        String replier = registerNamed("loud");
        String replierToken = login(replier, "Serenidad123");
        String admin = login("admin", "Serenidad2026");
        long threadId = createThread(authorToken, "ansiedad", "Hilo de quien pide calma",
                "Voy a pedir unos días de silencio en el foro");

        getAs("/api/members/me/settings", authorToken).andExpect(jsonPath("$.quietUntil").doesNotExist());
        getAs("/api/auth/me", authorToken).andExpect(jsonPath("$.quietUntil").doesNotExist());

        Instant before = Instant.now();
        JsonNode saved = jsonOf(putAs("/api/members/me/settings", authorToken, "{\"pauseDays\":7}")
                .andExpect(status().isOk()));
        Instant quietUntil = Instant.parse(saved.path("quietUntil").asText());
        assertThat(quietUntil).isAfter(before.plus(Duration.ofDays(6)))
                .isBefore(before.plus(Duration.ofDays(8)));
        getAs("/api/auth/me", authorToken).andExpect(jsonPath("$.quietUntil").value(quietUntil.toString()));

        Mockito.clearInvocations(pushDelivery, stream);
        postAs("/api/threads/" + threadId + "/posts", replierToken, "{\"content\":\"una respuesta durante la pausa\"}")
                .andExpect(status().isCreated());

        // Stored for later, invisible now.
        JsonNode inbox = jsonOf(getAs("/api/notifications", authorToken));
        assertThat(inbox.path("items").get(0).path("type").asText()).isEqualTo("REPLY");
        Mockito.verify(pushDelivery, Mockito.never()).enqueue(ArgumentMatchers.eq(author), ArgumentMatchers.any());
        Mockito.verify(stream, Mockito.never()).push(ArgumentMatchers.eq(author), ArgumentMatchers.anyString(),
                ArgumentMatchers.any());

        // A formal warning is a safety notice: it is pushed even during the pause.
        postAs("/api/moderation/users/" + author + "/warn", admin, "{\"reason\":\"tono brusco\",\"points\":1}")
                .andExpect(status().isOk());
        Mockito.verify(stream).push(ArgumentMatchers.eq(author), ArgumentMatchers.eq("notification"),
                ArgumentMatchers.any());
        Mockito.verify(pushDelivery).enqueue(ArgumentMatchers.eq(author), ArgumentMatchers.any());

        // Ending the pause: live delivery is back and nothing was lost.
        putAs("/api/members/me/settings", authorToken, "{\"pauseDays\":0}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.quietUntil").doesNotExist());
        Mockito.clearInvocations(pushDelivery, stream);
        postAs("/api/threads/" + threadId + "/posts", replierToken, "{\"content\":\"otra respuesta, ya sin pausa\"}")
                .andExpect(status().isCreated());
        Mockito.verify(stream).push(ArgumentMatchers.eq(author), ArgumentMatchers.eq("notification"),
                ArgumentMatchers.any());
        assertThat(jsonOf(getAs("/api/notifications", authorToken)).path("totalElements").asLong())
                .isGreaterThanOrEqualTo(3);
    }

    @Test
    void thePauseIsBoundedAndNeverNegative() throws Exception {
        String token = login(registerNamed("bounds"), "Serenidad123");
        putAs("/api/members/me/settings", token, "{\"pauseDays\":31}").andExpect(status().isBadRequest());
        putAs("/api/members/me/settings", token, "{\"pauseDays\":-1}").andExpect(status().isBadRequest());
        putAs("/api/members/me/settings", token, "{\"pauseDays\":30}").andExpect(status().isOk())
                .andExpect(jsonPath("$.quietUntil").exists());
    }
}
