package com.serenity.forum.settings;

import com.serenity.forum.support.BaseIntegrationTest;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the member settings center: notification
 * preferences, privacy policies, presence visibility, signature toggle,
 * cover personalization and password change.
 */
class SettingsFlowTest extends BaseIntegrationTest {

    @Test
    void settingsHaveDefaultsAndEveryToggleCanBeSaved() throws Exception {
        String member = registerNamed("tuner");
        String token = login(member, "Serenidad123");

        getAs("/api/members/me/settings", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.showOnline").value(true))
                .andExpect(jsonPath("$.dmPolicy").value("EVERYONE"))
                .andExpect(jsonPath("$.wallPolicy").value("EVERYONE"))
                .andExpect(jsonPath("$.notifyMentions").value(true))
                .andExpect(jsonPath("$.coverStyle").value("AURORA"));

        putAs("/api/members/me/settings", token, """
                {"showOnline":false,"dmPolicy":"NOBODY","wallPolicy":"NOBODY",
                 "notifyMentions":false,"coverStyle":"EMBER"}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.showOnline").value(false))
                .andExpect(jsonPath("$.dmPolicy").value("NOBODY"))
                .andExpect(jsonPath("$.wallPolicy").value("NOBODY"))
                .andExpect(jsonPath("$.notifyMentions").value(false))
                .andExpect(jsonPath("$.coverStyle").value("EMBER"));

        putAs("/api/members/me/settings", token, "{\"dmPolicy\":\"SOMETIMES\"}")
                .andExpect(status().isBadRequest());

        getAs("/api/members/" + member, token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.coverStyle").value("EMBER"))
                .andExpect(jsonPath("$.member.online").value(false))
                .andExpect(jsonPath("$.member.lastSeenAt").doesNotExist());
    }

    @Test
    void accountLanguageIsOptionalTravelsWithTheSessionAndOnlyAcceptsSpokenOnes() throws Exception {
        String member = registerNamed("polyglot");
        String token = login(member, "Serenidad123");

        // Nothing chosen yet: the browser decides on screen, Spanish in the mails.
        getAs("/api/members/me/settings", token).andExpect(jsonPath("$.lang").value(nullValue()));
        getAs("/api/auth/me", token).andExpect(jsonPath("$.lang").value(nullValue()));

        putAs("/api/members/me/settings", token, "{\"lang\":\"en\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lang").value("en"));
        // The choice comes back with the session, so another browser picks it up.
        getAs("/api/auth/me", token).andExpect(jsonPath("$.lang").value("en"));
        postAs("/api/auth/login", null,
                "{\"identifier\":\"" + member + "\",\"password\":\"Serenidad123\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.lang").value("en"));

        // Only languages the forum speaks; a partial update leaves it alone.
        putAs("/api/members/me/settings", token, "{\"lang\":\"fr\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0]").value("lang: idioma no disponible"));
        putAs("/api/members/me/settings", token, "{\"lang\":\"en-US\"}").andExpect(status().isBadRequest());
        putAs("/api/members/me/settings", token, "{\"notifyLikes\":false}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lang").value("en"));
        // The public card never carries it.
        getAs("/api/members/" + member, token).andExpect(jsonPath("$.member.lang").doesNotExist());
    }

    @Test
    void privacyPoliciesBlockDirectMessagesAndWallPosts() throws Exception {
        String owner = registerNamed("hermit");
        String visitor = registerNamed("stranger");
        String ownerToken = login(owner, "Serenidad123");
        String visitorToken = login(visitor, "Serenidad123");

        putAs("/api/members/me/settings", ownerToken,
                "{\"dmPolicy\":\"NOBODY\",\"wallPolicy\":\"NOBODY\"}")
                .andExpect(status().isOk());

        postAs("/api/conversations", visitorToken,
                "{\"title\":\"Hola de nuevo\",\"recipients\":[\"" + owner + "\"],\"message\":\"¿Cómo estás?\"}")
                .andExpect(status().isForbidden());

        postAs("/api/members/" + owner + "/wall", visitorToken, "{\"body\":\"Pásate por mi hilo\"}")
                .andExpect(status().isForbidden());

        putAs("/api/members/me/settings", ownerToken, "{\"dmPolicy\":\"FOLLOWING\",\"wallPolicy\":\"FOLLOWING\"}")
                .andExpect(status().isOk());

        postAs("/api/conversations", visitorToken,
                "{\"title\":\"Otra vez\",\"recipients\":[\"" + owner + "\"],\"message\":\"Sigo sin pasar\"}")
                .andExpect(status().isForbidden());

        // El propio dueño siempre puede escribir en su muro.
        postAs("/api/members/" + owner + "/wall", ownerToken, "{\"body\":\"Notas para quien pase\"}")
                .andExpect(status().isCreated());
    }

    @Test
    void notificationPreferencesSuppressMentionsAndSignatureToggleHidesSignatures() throws Exception {
        String author = registerNamed("writer");
        String quiet = registerNamed("quiet");
        String authorToken = login(author, "Serenidad123");
        String quietToken = login(quiet, "Serenidad123");

        putAs("/api/members/me", authorToken, "{\"bio\":null,\"location\":null,\"signature\":\"Saludos del foro\"}")
                .andExpect(status().isOk());
        putAs("/api/members/me/settings", quietToken, "{\"notifyMentions\":false}")
                .andExpect(status().isOk());

        long threadId = createThread(authorToken, "desahogo", "Ajustes en acción",
                "@" + quiet + " mira cómo se configuran los avisos");
        postAs("/api/threads/" + threadId + "/posts", authorToken,
                "{\"content\":\"Segundo mensaje con otra @" + quiet + "\"}")
                .andExpect(status().isCreated());

        JsonNode notifications = jsonOf(getAs("/api/notifications", quietToken));
        assertThat(notifications.path("items").size()).isZero();

        JsonNode before = jsonOf(getAs("/api/threads/" + threadId, authorToken));
        assertThat(before.path("posts").path("items").get(0).path("authorSignature").asText())
                .isEqualTo("Saludos del foro");

        putAs("/api/members/me/settings", authorToken, "{\"signatureEnabled\":false}")
                .andExpect(status().isOk());
        JsonNode after = jsonOf(getAs("/api/threads/" + threadId, authorToken));
        assertThat(after.path("posts").path("items").get(0).path("authorSignature").isNull()).isTrue();
    }

    @Test
    void passwordChangeVerifiesCurrentAndAllowsLoginWithTheNewOne() throws Exception {
        String member = registerNamed("rotator");
        String token = login(member, "Serenidad123");

        postAs("/api/auth/change-password", token,
                "{\"currentPassword\":\"MalaActual1\",\"newPassword\":\"NuevaClave123\"}")
                .andExpect(status().isBadRequest());

        postAs("/api/auth/change-password", token,
                "{\"currentPassword\":\"Serenidad123\",\"newPassword\":\"corta\"}")
                .andExpect(status().isBadRequest());

        postAs("/api/auth/change-password", token,
                "{\"currentPassword\":\"Serenidad123\",\"newPassword\":\"NuevaClave123\"}")
                .andExpect(status().isOk());

        postAs("/api/auth/login", null,
                "{\"identifier\":\"" + member + "\",\"password\":\"Serenidad123\"}")
                .andExpect(status().isUnauthorized());
        postAs("/api/auth/login", null,
                "{\"identifier\":\"" + member + "\",\"password\":\"NuevaClave123\"}")
                .andExpect(status().isOk());
    }
}
