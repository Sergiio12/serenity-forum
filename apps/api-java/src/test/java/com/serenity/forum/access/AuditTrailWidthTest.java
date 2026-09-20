package com.serenity.forum.access;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The security trail is a witness, never a cause of failure: what a visitor
 * typed at the login is stored bounded to the width of the column, however
 * long or strange it is.
 */
class AuditTrailWidthTest extends BaseIntegrationTest {

    @Test
    void emailAsIdentifierIsRejectedWithoutBreakingTheTrail() throws Exception {
        // The login accepts an email as identifier and emails are wider than
        // the 20 characters the trail allowed: the insert failed and the
        // endpoint answered 500 instead of 401.
        String email = "correo.largo.de.prueba" + System.nanoTime() + "@ejemplo.com";

        postAs("/api/auth/login", null, "{\"identifier\":\"" + email + "\",\"password\":\"ClaveErronea123\"}")
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Credenciales incorrectas."));

        String admin = login("admin", "Serenidad2026");
        boolean recorded = false;
        for (JsonNode entry : jsonOf(getAs("/api/admin/audit?page=0&size=50", admin)).path("items")) {
            recorded = recorded || ("login_failed".equals(entry.path("action").asText())
                    && email.equals(entry.path("actor").asText()));
        }
        assertThat(recorded)
                .as("el intento queda en la pista con el identificador completo")
                .isTrue();
    }

    @Test
    void oversizedIdentifierIsRejectedAtTheEdge() throws Exception {
        // Past the width of an email the identifier is a client error, so the
        // request never reaches the trail: validation answers first.
        String oversized = "sondeo@" + "0".repeat(400) + ".ejemplo.com";

        postAs("/api/auth/login", null, "{\"identifier\":\"" + oversized + "\",\"password\":\"ClaveErronea123\"}")
                .andExpect(status().isBadRequest());
    }
}
