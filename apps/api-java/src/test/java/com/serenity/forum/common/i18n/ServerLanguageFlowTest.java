package com.serenity.forum.common.i18n;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

import com.serenity.forum.support.BaseIntegrationTest;

import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The language of a problem response follows {@code Accept-Language} (ADR
 * 0027), through every lane: a domain exception, a Spring binding error, a
 * body validation and the security filters that answer before MVC.
 */
class ServerLanguageFlowTest extends BaseIntegrationTest {

    @Test
    @DisplayName("without a header the API answers in Spanish, as always")
    void spanishByDefault() throws Exception {
        mockMvc.perform(get("/api/threads/999999999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Hilo no encontrado: 999999999"));
    }

    @Test
    @DisplayName("Accept-Language: en translates a domain exception, arguments included")
    void englishDomainException() throws Exception {
        mockMvc.perform(get("/api/threads/999999999").header(HttpHeaders.ACCEPT_LANGUAGE, "en-US,en;q=0.9"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Thread not found: 999999999"));
    }

    @Test
    @DisplayName("a language the server does not speak gets Spanish, not a key")
    void unknownLanguageGetsSpanish() throws Exception {
        mockMvc.perform(get("/api/threads/999999999").header(HttpHeaders.ACCEPT_LANGUAGE, "de"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Hilo no encontrado: 999999999"));
    }

    @Test
    @DisplayName("Spring's own binding errors are translated too, with what the person sent as argument")
    void englishBindingError() throws Exception {
        mockMvc.perform(get("/api/auth/username-available").header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Missing required parameter 'username'."));
    }

    @Test
    @DisplayName("validation messages of a request body are translated one by one")
    void englishValidationMessages() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"" + "x".repeat(130) + "\",\"password\":\"p\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("The request contains invalid fields."))
                .andExpect(jsonPath("$.errors").value(
                        hasItem("identifier: the identifier cannot exceed 120 characters")));
    }

    @Test
    @DisplayName("the security filter answers in the language of the header, before MVC runs")
    void englishSecurityRejection() throws Exception {
        mockMvc.perform(get("/api/notifications").header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Not authenticated."));
        mockMvc.perform(get("/api/notifications"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("No autenticado."));
    }

    @Test
    @DisplayName("a wrong login answers in English without revealing more than in Spanish")
    void englishBadCredentials() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"nadie_" + System.nanoTime() + "\",\"password\":\"Serenidad123\"}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Incorrect credentials."));
    }
}
