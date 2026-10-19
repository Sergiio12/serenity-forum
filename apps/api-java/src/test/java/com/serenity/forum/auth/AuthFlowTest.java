package com.serenity.forum.auth;

import com.serenity.forum.notification.NotificationStreamService;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the authentication flow.
 */
class AuthFlowTest extends BaseIntegrationTest {

    @Autowired
    private NotificationStreamService streams;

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
                {"identifier":"%s","password":"Serenidad123"}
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
                {"ageConfirmed":true,"username":"%s","email":"%s@test.local","password":"Serenidad123"}
                """.formatted(username, username);
        postAs("/api/auth/register", null, body).andExpect(status().isCreated());
        postAs("/api/auth/register", null, body).andExpect(status().isConflict());
    }

    @Test
    void rejectsCaseInsensitiveDuplicates() throws Exception {
        String username = "case" + System.nanoTime();
        String body = """
                {"ageConfirmed":true,"username":"%s","email":"%s@test.local","password":"Serenidad123"}
                """.formatted(username, username);
        postAs("/api/auth/register", null, body).andExpect(status().isCreated());
        String upperBody = """
                {"ageConfirmed":true,"username":"%s","email":"%s@other.local","password":"Serenidad123"}
                """.formatted(username.toUpperCase(java.util.Locale.ROOT), username);
        postAs("/api/auth/register", null, upperBody).andExpect(status().isConflict());
    }

    @Test
    void rejectsReservedUsernames() throws Exception {
        String body = """
                {"ageConfirmed":true,"username":"staff","email":"staffuser%s@test.local","password":"Serenidad123"}
                """.formatted(System.nanoTime());
        postAs("/api/auth/register", null, body)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Ese nombre de usuario está reservado para el equipo."));
    }

    @Test
    void reportsUsernameAvailabilityLive() throws Exception {
        String free = "libre" + System.nanoTime();
        mockMvc.perform(get("/api/auth/username-available").param("username", free))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(true));
        mockMvc.perform(get("/api/auth/username-available").param("username", "nube_tinta"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false))
                .andExpect(jsonPath("$.reason").value("Ese nombre de usuario ya está en uso."));
        mockMvc.perform(get("/api/auth/username-available").param("username", "staff"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false))
                .andExpect(jsonPath("$.reason").value("Ese nombre de usuario está reservado para el equipo."));
        mockMvc.perform(get("/api/auth/username-available").param("username", "con espacios"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.available").value(false));
    }

    @Test
    void rejectsBadCredentials() throws Exception {
        String body = """
                {"identifier":"ghost","password":"WrongSerenidad123"}
                """;
        postAs("/api/auth/login", null, body).andExpect(status().isUnauthorized());
    }

    @Test
    void rejectsInvalidRegistrations() throws Exception {
        String body = """
                {"ageConfirmed":true,"username":"a","email":"not-an-email","password":"123"}
                """;
                postAs("/api/auth/register", null, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors").isNotEmpty());
    }

    @Test
    void rejectsLongButWeakPasswords() throws Exception {
        // Larga pero sin clases de caracteres: la política es la misma en la
        // API que en la SPA; no depende de lo que pida el cliente.
        String body = """
                {"ageConfirmed":true,"username":"debilsinclases","email":"debil@test.local",
                 "password":"solo-letras-aqui"}
                """;
        postAs("/api/auth/register", null, body)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors").isNotEmpty());
    }

    @Test
    void rejectsWeakPasswordChanges() throws Exception {
        String token = register("cambiador");
        String body = """
                {"currentPassword":"Serenidad123","newPassword":"solo-letras-aqui"}
                """;
        postAs("/api/auth/change-password", token, body)
                .andExpect(status().isBadRequest());
    }

    @Test
    void revokesEverySessionOnDemand() throws Exception {
        String account = "comprospecto";
        String registration = """
                {"ageConfirmed":true,"username":"comprospecto","email":"comprospecto@test.local",
                 "password":"Serenidad123"}
                """;
        postAs("/api/auth/register", null, registration).andExpect(status().isCreated());
        String token = login(account, "Serenidad123");
        // A live channel opened with the session dies with it (S-37).
        streams.subscribe(account);
        assertThat(streams.openStreams(account)).isEqualTo(1);

        postAs("/api/auth/logout-sessions", token, null).andExpect(status().isNoContent());
        getAs("/api/auth/me", token).andExpect(status().isUnauthorized()); // este también muere
        assertThat(streams.openStreams(account)).isZero();

        // Solo murieron las sesiones: el mismo identificador vuelve a entrar sin problema.
        String backIn = """
                {"identifier":"comprospecto","password":"Serenidad123"}
                """;
        postAs("/api/auth/login", null, backIn).andExpect(status().isOk());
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
