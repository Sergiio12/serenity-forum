package com.serenity.forum.resource;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Public reading and staff editing contract for the per-forum wiki. */
class ForumResourceFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void publishesResourcesPerForumAndVisitorsCanReadThem() throws Exception {
        String staff = demoToken("EquipoSerenidad");
        String body = """
                {"title":"Respirar durante una pausa","summary":"Una guía breve para volver al presente.",
                 "body":"Para un momento. Apoya los pies y deja que la respiración encuentre su ritmo.",
                 "externalUrl":"https://www.example.org/respirar"}
                """;

        MvcResult created = postAs("/api/categories/guias/resources", staff, body)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("Respirar durante una pausa"))
                .andExpect(jsonPath("$.categorySlug").value("guias"))
                .andExpect(jsonPath("$.author.username").value("EquipoSerenidad"))
                .andReturn();
        String key = objectMapper.readTree(created.getResponse().getContentAsString()).path("publicKey").asText();

        JsonNode list = jsonOf(getAs("/api/categories/guias/resources", null));
        assertThat(containsKey(list.path("items"), key)).isTrue();
        JsonNode detail = jsonOf(getAs("/api/categories/guias/resources/" + key, null));
        assertThat(detail.path("body").asText()).contains("Apoya los pies");
        assertThat(detail.path("externalUrl").asText()).isEqualTo("https://www.example.org/respirar");
    }

    @Test
    void membersCannotEditAndStaffCanUpdateWithoutChangingTheForum() throws Exception {
        String staff = demoToken("EquipoSerenidad");
        MvcResult created = postAs("/api/categories/guias/resources", staff,
                "{\"title\":\"Referencia de apoyo\",\"summary\":\"Datos contrastados.\","
                        + "\"body\":\"Consulta esta ficha cuando necesites una fuente fiable.\"}")
                .andExpect(status().isCreated()).andReturn();
        String key = objectMapper.readTree(created.getResponse().getContentAsString()).path("publicKey").asText();

        String member = registerNamed("resourceviewer");
        String memberToken = login(member, "Serenidad123");
        putAs("/api/categories/guias/resources/" + key, memberToken,
                "{\"title\":\"Cambio no autorizado\",\"summary\":\"no\",\"body\":\"no\"}")
                .andExpect(status().isForbidden());

        putAs("/api/categories/guias/resources/" + key, staff,
                "{\"title\":\"Referencia actualizada\",\"summary\":\"Datos revisados.\","
                        + "\"body\":\"Esta versión ha sido revisada por el equipo.\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Referencia actualizada"))
                .andExpect(jsonPath("$.categorySlug").value("guias"));
        getAs("/api/categories/ansiedad/resources/" + key, null).andExpect(status().isNotFound());

        // Each staff change to a resource page leaves a trace with its reference and title (S-108).
        assertThat(auditTrail.findAll().stream()
                .filter(entry -> "EquipoSerenidad".equals(entry.getActor()) && entry.getDetail().contains(key))
                .map(entry -> entry.getAction()))
                .contains("resource_published", "resource_updated");
    }

    @Test
    void validatesExternalLinksAndKeepsRetiredPagesOutOfPublicReads() throws Exception {
        String staff = demoToken("EquipoSerenidad");
        postAs("/api/categories/guias/resources", staff,
                "{\"title\":\"Enlace inseguro\",\"summary\":\"No debe guardarse.\","
                        + "\"body\":\"Contenido\",\"externalUrl\":\"javascript:alert(1)\"}")
                .andExpect(status().isBadRequest());

        MvcResult created = postAs("/api/categories/guias/resources", staff,
                "{\"title\":\"Página temporal\",\"summary\":\"Se retira después.\","
                        + "\"body\":\"Contenido que ya no debe mostrarse.\"}")
                .andExpect(status().isCreated()).andReturn();
        String key = objectMapper.readTree(created.getResponse().getContentAsString()).path("publicKey").asText();

        deleteAs("/api/categories/guias/resources/" + key, staff)
                .andExpect(status().isNoContent());
        getAs("/api/categories/guias/resources/" + key, null).andExpect(status().isNotFound());
        assertThat(containsKey(jsonOf(getAs("/api/categories/guias/resources", null)).path("items"), key))
                .isFalse();
    }

    private boolean containsKey(JsonNode items, String key) {
        for (JsonNode item : items) {
            if (key.equals(item.path("publicKey").asText())) {
                return true;
            }
        }
        return false;
    }

    private String demoToken(String username) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + username + "\",\"password\":\""
                        + DEMO_PASSWORD + "\"}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }
}
