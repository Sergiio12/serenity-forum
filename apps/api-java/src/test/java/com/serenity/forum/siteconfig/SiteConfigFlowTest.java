package com.serenity.forum.siteconfig;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The board configuration: public to read, administrator-only to write, and
 * its registration switch is enforced on the register endpoint.
 */
class SiteConfigFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void anyoneReadsTheConfigurationAndOnlyAdminsChangeIt() throws Exception {
        getAs("/api/site", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.siteName").value("Serenity"))
                .andExpect(jsonPath("$.registrationOpen").value(true));

        String member = registerNamed("visitante");
        putAs("/api/admin/site", login(member, "Serenidad123"),
                "{\"siteName\":\"Otro\",\"tagline\":\"x\",\"registrationOpen\":true,"
                        + "\"rulesText\":\"\",\"accessMode\":\"PUBLIC\"}")
                .andExpect(status().isForbidden());

        String adminToken = login("admin", DEMO_PASSWORD);
        putAs("/api/admin/site", adminToken,
                "{\"siteName\":\"Serenidad\",\"tagline\":\"Espacio seguro\",\"registrationOpen\":false,"
                        + "\"rulesText\":\"Respeta y cuida.\",\"accessMode\":\"PUBLIC\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.siteName").value("Serenidad"))
                .andExpect(jsonPath("$.registrationOpen").value(false));

        // Registration is now closed for everybody.
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/auth/register")
                        .contentType("application/json")
                        .content("{\"ageConfirmed\":true,\"username\":\"rechazado\",\"email\":\"r@test.local\","
                                + "\"password\":\"Serenidad123\"}"))
                .andExpect(status().isBadRequest());

        // Invalid payloads are rejected by validation.
        putAs("/api/admin/site", adminToken,
                "{\"siteName\":\"\",\"tagline\":\"x\",\"registrationOpen\":true,\"rulesText\":\"\","
                        + "\"accessMode\":\"PUBLIC\"}")
                .andExpect(status().isBadRequest());

        // Restore the defaults so other tests register normally.
        putAs("/api/admin/site", adminToken,
                "{\"siteName\":\"Serenity\",\"tagline\":\"Foro comunitario de salud mental\","
                        + "\"registrationOpen\":true,\"rulesText\":\"\",\"accessMode\":\"PUBLIC\"}")
                .andExpect(status().isOk());
        var config = jsonOf(getAs("/api/site", null));
        assertThat(config.path("registrationOpen").asBoolean()).isTrue();
        assertThat(config.path("accessMode").asText()).isEqualTo("PUBLIC");
    }
}
