package com.serenity.forum.auth;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the authentication flow.
 */
class AuthFlowTest extends BaseIntegrationTest {

    @Test
    void registersLogsInAndExposesCurrentMember() throws Exception {
        String token = register("authuser");

        getAs("/api/auth/me", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").isNotEmpty())
                .andExpect(jsonPath("$.role").value("MEMBER"))
                .andExpect(jsonPath("$.title").value("Nuevo miembro"))
                .andExpect(jsonPath("$.postCount").value(0));

        String me = jsonOf(getAs("/api/auth/me", token)).path("username").asText();
        String body = """
                {"identifier":"%s","password":"Password123"}
                """.formatted(me);
        postAs("/api/auth/login", null, body)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.user.username").value(me));
    }

    @Test
    void rejectsDuplicatedUsernames() throws Exception {
        String username = "dup" + System.nanoTime();
        String body = """
                {"username":"%s","email":"%s@test.local","password":"Password123"}
                """.formatted(username, username);
        postAs("/api/auth/register", null, body).andExpect(status().isCreated());
        postAs("/api/auth/register", null, body).andExpect(status().isConflict());
    }

    @Test
    void rejectsBadCredentials() throws Exception {
        String body = """
                {"identifier":"ghost","password":"WrongPassword123"}
                """;
        postAs("/api/auth/login", null, body).andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsInvalidRegistrations() throws Exception {
        String body = """
                {"username":"a","email":"not-an-email","password":"123"}
                """;
        postAs("/api/auth/register", null, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors").isNotEmpty());
    }

    @Test
    void hidesPrivateEndpointsWithoutToken() throws Exception {
        String response = mockMvc.perform(post("/api/categories/ansiedad/threads")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"titulo de prueba\",\"content\":\"contenido de prueba largo\"}"))
                .andExpect(status().isUnauthorized())
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(response).isNotBlank();
    }
}
