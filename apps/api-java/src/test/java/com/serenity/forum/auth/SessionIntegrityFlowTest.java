package com.serenity.forum.auth;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The backend is the single source of truth of a session: remember-me extends
 * the lifetime, a password change revokes every older token, and the
 * "possibly related accounts" tool stays administrator-only —its hint rides on
 * confidential sign-in data— and never leaks addresses.
 */
class SessionIntegrityFlowTest extends BaseIntegrationTest {

    /** Decodes the exp claim of a token without verifying the signature. */
    private long expOf(String token) throws Exception {
        String payload = new String(Base64.getUrlDecoder().decode(token.split("\\.")[1]), StandardCharsets.UTF_8);
        return new com.fasterxml.jackson.databind.ObjectMapper().readTree(payload).path("exp").asLong();
    }

    @Test
    void rememberMeExtendsTheSessionAndTheNormalOneStaysAroundADay() throws Exception {
        String member = registerNamed("sesion");

        String body = "{\"identifier\":\"" + member + "\",\"password\":\"Serenidad123\"}";
        String normal = postAs("/api/auth/login", null, body)
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String normalToken = new com.fasterxml.jackson.databind.ObjectMapper()
                .readTree(normal).path("token").asText();

        String rememberedBody = "{\"identifier\":\"" + member + "\",\"password\":\"Serenidad123\",\"remember\":true}";
        String remembered = postAs("/api/auth/login", null, rememberedBody)
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String rememberedToken = new com.fasterxml.jackson.databind.ObjectMapper()
                .readTree(remembered).path("token").asText();

        long now = System.currentTimeMillis() / 1000;
        assertThat(expOf(normalToken) - now).isLessThan(60L * 26 * 60);
        assertThat(expOf(rememberedToken) - now).isGreaterThan(60L * 60 * 24 * 27);
    }

    @Test
    void passwordChangeRevokesEveryOlderTokenAndKeepsTheCurrentDevice() throws Exception {
        String member = registerNamed("rotador");
        String oldToken = login(member, "Serenidad123");

        String response = postAs("/api/auth/change-password", oldToken,
                "{\"currentPassword\":\"Serenidad123\",\"newPassword\":\"NuevaClave123\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn().getResponse().getContentAsString();
        String newToken = new com.fasterxml.jackson.databind.ObjectMapper()
                .readTree(response).path("token").asText();

        // The old token is dead, the fresh one works.
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + oldToken))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + newToken))
                .andExpect(status().isOk());

        // And the new password is the only accepted one.
        postAs("/api/auth/login", null,
                "{\"identifier\":\"" + member + "\",\"password\":\"Serenidad123\"}")
                .andExpect(status().isUnauthorized());
    }

    @Test
    void relatedAccountsStayWithAdministratorsAndNeverShowAddresses() throws Exception {
        String admin = "admin";
        String adminToken = login(admin, "Serenidad2026");
        String memberToken;
        {
            String member = registerNamed("curioso");
            memberToken = login(member, "Serenidad123");
        }

        // Two neighbours share the access address; a third one does not.
        String neighbour = registerNamed("vecino");
        mockMvc.perform(post("/api/auth/login")
                        .header("X-Forwarded-For", "203.0.113.77")
                        .contentType("application/json")
                        .content("{\"identifier\":\"admin\",\"password\":\"Serenidad2026\"}"))
                .andExpect(status().isOk());
        mockMvc.perform(post("/api/auth/login")
                        .header("X-Forwarded-For", "203.0.113.77")
                        .contentType("application/json")
                        .content("{\"identifier\":\"" + neighbour + "\",\"password\":\"Serenidad123\"}"))
                .andExpect(status().isOk());
        String outsider = registerNamed("foraneo");
        mockMvc.perform(post("/api/auth/login")
                        .header("X-Forwarded-For", "198.51.100.9")
                        .contentType("application/json")
                        .content("{\"identifier\":\"" + outsider + "\",\"password\":\"Serenidad123\"}"))
                .andExpect(status().isOk());

        String related = mockMvc.perform(get("/api/moderation/related/" + admin)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        // Con el historial completo de accesos, el vecino sigue detectado.
        org.assertj.core.api.Assertions.assertThat(related).contains("\"username\":\"" + neighbour + "\"");
        org.assertj.core.api.Assertions.assertThat(related).contains("sharedAccesses");
        // The trail names who looked and whom they looked up (S-92).
        org.assertj.core.api.Assertions.assertThat(auditTrail.findAll().stream()
                .filter(entry -> "related_accounts_checked".equals(entry.getAction()))
                .filter(entry -> admin.equals(entry.getActor()) && entry.getDetail().contains("de " + admin))
                .count()).isEqualTo(1);

        // A plain member gets nothing: the tool is administration-only.
        mockMvc.perform(get("/api/moderation/related/" + admin)
                        .header("Authorization", "Bearer " + memberToken))
                .andExpect(status().isForbidden());

        // Ni siquiera el equipo de moderación: el enlace nace de datos
        // confidenciales de inicio de sesión, así que la línea está en ADMIN.
        String staffToken = login("EquipoSerenidad", "Serenidad2026");
        mockMvc.perform(get("/api/moderation/related/" + admin)
                        .header("Authorization", "Bearer " + staffToken))
                .andExpect(status().isForbidden());

        // The response carries usernames, never addresses.
        String body = mockMvc.perform(get("/api/moderation/related/" + admin)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("203.0.113");
    }
}
