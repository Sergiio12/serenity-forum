package com.serenity.forum.siteconfig;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * ADR 0037: the team's contact address is optional, validated, and public
 * once set —it is the one door left to somebody who cannot sign in.
 */
class SiteContactEmailTest extends BaseIntegrationTest {

    private static final String BASE = "{\"siteName\":\"Serenity\",\"tagline\":\"Foro comunitario de salud mental\","
            + "\"registrationOpen\":true,\"rulesText\":\"\",\"accessMode\":\"PUBLIC\"";

    @AfterEach
    void clearAddress() throws Exception {
        putAs("/api/admin/site", login("admin", "Serenidad2026"), BASE + ",\"contactEmail\":\"\"}")
                .andExpect(status().isOk());
    }

    @Test
    void theAddressIsOptionalValidatedAndPublishedToEveryone() throws Exception {
        String admin = login("admin", "Serenidad2026");

        // Older consoles that do not send the field keep working, and nothing is published.
        putAs("/api/admin/site", admin, BASE + "}").andExpect(status().isOk());
        assertThat(jsonOf(mockMvc.perform(get("/api/site"))).path("contactEmail").isNull()).isTrue();

        putAs("/api/admin/site", admin, BASE + ",\"contactEmail\":\"no-es-una-direccion\"}")
                .andExpect(status().isBadRequest());

        putAs("/api/admin/site", admin, BASE + ",\"contactEmail\":\"equipo@serenity.example\"}")
                .andExpect(status().isOk());
        assertThat(jsonOf(mockMvc.perform(get("/api/site"))).path("contactEmail").asText())
                .as("sin sesión también se ve: es para quien no puede entrar")
                .isEqualTo("equipo@serenity.example");

        putAs("/api/admin/site", admin, BASE + ",\"contactEmail\":\"\"}").andExpect(status().isOk());
        assertThat(jsonOf(mockMvc.perform(get("/api/site"))).path("contactEmail").isNull()).isTrue();
    }
}
