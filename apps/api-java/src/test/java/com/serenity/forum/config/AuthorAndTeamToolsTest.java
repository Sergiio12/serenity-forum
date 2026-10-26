package com.serenity.forum.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * S-61, the second half of the authorization matrix after
 * {@link StaffToolsOutsidePerimeterTest}: what belongs to its author (a
 * message, a poll, a private conversation) and what belongs to the team by
 * role rather than by delegated permission (the calendar, the resource wiki)
 * must refuse a member who is neither. The expected answer is spelled out per
 * row: {@code 403} where the resource is public anyway and {@code 404} where
 * even its existence is private (a conversation one is not part of).
 */
class AuthorAndTeamToolsTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final String TEST_PASSWORD = "Serenidad123";

    @Test
    @DisplayName("a stranger can neither act as the author nor as the team, and a guest is asked to sign in")
    void aStrangerIsNeitherTheAuthorNorTheTeam() throws Exception {
        String author = registerNamed("autora");
        String authorToken = login(author, TEST_PASSWORD);
        String stranger = login(registerNamed("ajeno"), TEST_PASSWORD);
        String staff = login("EquipoSerenidad", DEMO_PASSWORD);

        long threadId = jsonOf(postAs("/api/categories/desahogo/threads", authorToken, """
                {"title":"Hilo con encuesta de su autora","content":"Mensaje inicial del hilo.",
                 "poll":{"question":"¿Qué te ayuda más?","options":["Pasear","Escribir"]}}
                """)).path("id").asLong();
        long postId = jsonOf(getAs("/api/threads/" + threadId, authorToken))
                .path("posts").path("items").get(0).path("id").asLong();
        long conversationId = jsonOf(postAs("/api/conversations", authorToken,
                "{\"title\":\"Entre nosotras\",\"recipients\":[\"EquipoSerenidad\"],\"message\":\"Hola, equipo.\"}"))
                .path("id").asLong();
        String eventRef = jsonOf(postAs("/api/events", staff, """
                {"title":"Encuentro del mes","description":"Charla tranquila.","startsAt":"2030-01-10T18:00:00Z"}
                """)).path("publicKey").asText();
        String resourceRef = jsonOf(postAs("/api/categories/desahogo/resources", staff, """
                {"title":"Guía breve","summary":"Qué hacer en un mal día.","body":"Respira. Pide ayuda. Descansa."}
                """)).path("publicKey").asText();
        assertThat(eventRef).isNotBlank();
        assertThat(resourceRef).isNotBlank();
        assertThat(postId).isPositive();

        List<Object[]> tools = List.of(
                // --- what belongs to its author ---
                new Object[] {"PUT", "/api/posts/" + postId, "{\"content\":\"Texto cambiado por otra persona\"}", 403},
                new Object[] {"DELETE", "/api/posts/" + postId, null, 403},
                new Object[] {"POST", "/api/threads/" + threadId + "/poll/close", null, 403},
                new Object[] {"POST", "/api/conversations/" + conversationId + "/messages",
                        "{\"body\":\"Me cuelo en la conversación\"}", 404},
                new Object[] {"POST", "/api/conversations/" + conversationId + "/read", null, 404},
                new Object[] {"POST", "/api/conversations/" + conversationId + "/leave", null, 404},
                // --- what belongs to the team by role ---
                new Object[] {"POST", "/api/events",
                        "{\"title\":\"Otro\",\"description\":\"x\",\"startsAt\":\"2030-02-01T10:00:00Z\"}", 403},
                new Object[] {"PUT", "/api/events/" + eventRef,
                        "{\"title\":\"Cambiado\",\"description\":\"x\",\"startsAt\":\"2030-02-01T10:00:00Z\"}", 403},
                new Object[] {"DELETE", "/api/events/" + eventRef, null, 403},
                new Object[] {"POST", "/api/categories/desahogo/resources",
                        "{\"title\":\"Otra guía\",\"summary\":\"x\",\"body\":\"y\"}", 403},
                new Object[] {"PUT", "/api/categories/desahogo/resources/" + resourceRef,
                        "{\"title\":\"Cambiada\",\"summary\":\"x\",\"body\":\"y\"}", 403},
                new Object[] {"DELETE", "/api/categories/desahogo/resources/" + resourceRef, null, 403});

        List<String> leaks = new ArrayList<>();
        for (Object[] tool : tools) {
            int asGuest = mockMvc.perform(call(tool, null)).andReturn().getResponse().getStatus();
            int asStranger = mockMvc.perform(call(tool, stranger)).andReturn().getResponse().getStatus();
            if (asGuest != 401 || asStranger != (int) tool[3]) {
                leaks.add(tool[0] + " " + tool[1] + " → guest " + asGuest + ", member " + asStranger
                        + " (expected 401 / " + tool[3] + ")");
            }
        }
        assertThat(leaks).as("author or team tools that answered something unexpected").isEmpty();

        // Nothing moved: the message keeps its text, the poll is open, the conversation has one message.
        JsonNode thread = jsonOf(getAs("/api/threads/" + threadId, authorToken));
        assertThat(thread.path("posts").path("items").get(0).path("content").asText())
                .contains("Mensaje inicial del hilo.");
        assertThat(thread.path("poll").path("closed").asBoolean()).isFalse();
        assertThat(jsonOf(getAs("/api/conversations/" + conversationId, authorToken)).path("messages").size())
                .isEqualTo(1);
        getAs("/api/events/" + eventRef, stranger).andExpect(result -> assertThat(result.getResponse().getStatus())
                .isEqualTo(200));
    }

    private static MockHttpServletRequestBuilder call(Object[] tool, String token) {
        MockHttpServletRequestBuilder builder = request(HttpMethod.valueOf((String) tool[0]), (String) tool[1])
                .contentType(MediaType.APPLICATION_JSON);
        if (tool[2] != null) {
            builder = builder.content((String) tool[2]);
        }
        return token == null ? builder : builder.header("Authorization", "Bearer " + token);
    }
}
