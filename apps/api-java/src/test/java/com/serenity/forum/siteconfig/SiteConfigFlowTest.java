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

    /**
     * S-49: a console that edits only the access mode must not be able to wipe
     * the texts it did not load. Omitted texts keep their value; "" clears them.
     */
    @Test
    void omittedTextsKeepTheirValueAndEmptyStringsClearThem() throws Exception {
        String adminToken = login("admin", DEMO_PASSWORD);
        putAs("/api/admin/site", adminToken,
                "{\"siteName\":\"Serenity\",\"tagline\":\"Lema propio\",\"registrationOpen\":true,"
                        + "\"rulesText\":\"Normas propias.\",\"accessMode\":\"PUBLIC\","
                        + "\"contactEmail\":\"equipo@serenity.example\"}")
                .andExpect(status().isOk());

        // Access-mode only: the texts survive.
        var afterPatch = jsonOf(putAs("/api/admin/site", adminToken,
                "{\"siteName\":\"Serenity\",\"registrationOpen\":true,\"accessMode\":\"PRIVATE\"}")
                .andExpect(status().isOk()));
        assertThat(afterPatch.path("accessMode").asText()).isEqualTo("PRIVATE");
        assertThat(afterPatch.path("tagline").asText()).isEqualTo("Lema propio");
        assertThat(afterPatch.path("rulesText").asText()).isEqualTo("Normas propias.");
        assertThat(afterPatch.path("contactEmail").asText()).isEqualTo("equipo@serenity.example");

        // Explicit empty strings clear them (back to the built-in texts, no address).
        var cleared = jsonOf(putAs("/api/admin/site", adminToken,
                "{\"siteName\":\"Serenity\",\"tagline\":\"\",\"registrationOpen\":true,\"rulesText\":\"\","
                        + "\"accessMode\":\"PUBLIC\",\"contactEmail\":\"\"}")
                .andExpect(status().isOk()));
        assertThat(cleared.path("tagline").asText()).isEqualTo("Foro comunitario de salud mental");
        assertThat(cleared.path("rulesText").asText()).isNotEqualTo("Normas propias.");
        assertThat(cleared.path("contactEmail").isNull()).isTrue();
    }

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

        // A mode the API does not know is refused, never read as "open" (S-102).
        putAs("/api/admin/site", adminToken,
                "{\"siteName\":\"Serenity\",\"tagline\":\"x\",\"registrationOpen\":true,\"rulesText\":\"\","
                        + "\"accessMode\":\"private\"}")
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
