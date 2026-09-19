package com.serenity.forum.common;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletResponse;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The problem document written from the filters: shape, encoding and —above
 * all— escaping. These paths answer outside the MVC handlers, so nothing else
 * guarantees that what they write is valid JSON.
 */
class ProblemResponsesTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void writesTheSameMembersAsTheMvcHandlers() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        ProblemResponses.write(mapper, response, HttpStatus.UNAUTHORIZED.value(), null,
                "No autenticado.", "/api/members/me/settings");

        assertThat(response.getStatus()).isEqualTo(401);
        // El charset forma parte del content-type real de la respuesta.
        assertThat(response.getContentType()).startsWith("application/problem+json");
        assertThat(response.getCharacterEncoding()).isEqualTo("UTF-8");

        JsonNode body = mapper.readTree(response.getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.path("type").asText()).isEqualTo("about:blank");
        assertThat(body.path("title").asText()).isEqualTo("Unauthorized");
        assertThat(body.path("status").asInt()).isEqualTo(401);
        assertThat(body.path("detail").asText()).isEqualTo("No autenticado.");
        assertThat(body.path("instance").asText()).isEqualTo("/api/members/me/settings");
    }

    @Test
    void aHostilePathOrDetailCannotBreakTheDocument() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        // A quote, a backslash and a newline in the members that come from the
        // request: concatenated by hand, any of them produced invalid JSON.
        ProblemResponses.write(mapper, response, HttpStatus.FORBIDDEN.value(), "Foro privado",
                "Ruta \"rara\" con \\ y \n salto", "/api/x\"y\\z");

        JsonNode body = mapper.readTree(response.getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.path("title").asText()).isEqualTo("Foro privado");
        assertThat(body.path("status").asInt()).isEqualTo(403);
        assertThat(body.path("detail").asText()).contains("Ruta \"rara\"").contains("salto");
        assertThat(body.path("instance").asText()).startsWith("/api/x");
    }

    @Test
    void withoutPathThereIsNoInstanceMember() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        ProblemResponses.write(mapper, response, HttpStatus.NOT_ACCEPTABLE.value(), null,
                "Formato no aceptable.", null);

        JsonNode body = mapper.readTree(response.getContentAsString(StandardCharsets.UTF_8));
        // Sin ruta no hay instancia que publicar: el miembro sale vacío (nulo o
        // ausente), nunca inventado. En un filtro real la ruta siempre existe;
        // la rama es defensiva.
        assertThat(body.path("instance").asText(""))
                .as("sin ruta no se publica instance")
                .isEmpty();
        assertThat(body.path("title").asText()).isEqualTo("Not Acceptable");
    }

    @Test
    void nonAsciiSurvivesTheRoundTrip() throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();

        ProblemResponses.write(mapper, response, HttpStatus.BAD_REQUEST.value(), null,
                "Falta el parámetro obligatorio «etiqueta».", "/api/búsqueda/ñandú");

        JsonNode body = mapper.readTree(response.getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.path("detail").asText()).contains("«etiqueta»");
        assertThat(body.path("instance").asText()).contains("búsqueda");
    }
}
