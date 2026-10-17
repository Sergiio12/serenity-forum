package com.serenity.forum.access;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The NDJSON export of the security trail that feeds the offline audit
 * console (tools/audit-viewer): contract of the dump, filters and access.
 */
class AuditExportFlowTest extends BaseIntegrationTest {

    @Test
    void dumpIsAudienceRestrictedAndFollowsTheDocumentedContract() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String member = registerNamed("curioso_audit");

        getAs("/api/admin/audit/export", login(member, "Serenidad123")).andExpect(status().isForbidden());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/admin/audit/export")).andExpect(status().isUnauthorized());

        String body = getAs("/api/admin/audit/export?limit=5", admin)
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition",
                        org.hamcrest.Matchers.containsString("serenity-audit-")))
                .andReturn().getResponse().getContentAsString();

        assertThat(body).isNotBlank();
        String firstLine = body.lines().findFirst().orElseThrow();
        var row = objectMapper.readTree(firstLine);
        assertThat(row.fieldNames()).toIterable()
                .containsExactlyInAnyOrder("id", "actor", "action", "detail", "createdAt");
        assertThat(row.path("action").asText()).isNotBlank();
        // Una línea por objeto: el número de líneas nunca supera el límite.
        assertThat(body.lines().count()).isLessThanOrEqualTo(5);
        assertThat(body).endsWith("\n");
    }

    @Test
    void filtersAndRejectsMalformedWindows() throws Exception {
        String admin = login("admin", "Serenidad2026");
        getAs("/api/admin/audit/export?limit=99999", admin).andExpect(status().isOk());

        getAs("/api/admin/audit/export?since=ayer", admin).andExpect(status().isBadRequest());
        getAs("/api/admin/audit/export?since=2026-09-02T00:00:00Z&until=2026-09-01T00:00:00Z", admin)
                .andExpect(status().isBadRequest());

        // Un actor inexistente devuelve un cuerpo vacío, no un error.
        String empty = getAs("/api/admin/audit/export?actor=nadie_" + System.nanoTime(), admin)
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(empty).isEmpty();
    }

    @Test
    void actionHistogramCountsEveryCodeOfTheTrail() throws Exception {
        String admin = login("admin", "Serenidad2026");

        // El histograma se lee de todo el registro, no solo de lo que ha hecho
        // esta prueba: si el contexto arranca limpio y esta clase se ejecuta la
        // primera, la tabla está vacía y comprobar «hay algo» mide el azar del
        // orden de ejecución. Así que la prueba deja su propia huella y luego
        // exige encontrarla, con el recuento que ha provocado.
        registerNamed("historial");
        int failedLogins = 2;
        for (int attempt = 0; attempt < failedLogins; attempt++) {
            mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                            .post("/api/auth/login")
                            .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                            .content("{\"identifier\":\"nadie_historial\",\"password\":\"WrongSerenidad123\"}"))
                    .andExpect(status().isUnauthorized());
        }

        var actions = jsonOf(getAs("/api/admin/audit/actions", admin));
        assertThat(actions.isArray()).isTrue();
        assertThat(actions.size()).isPositive();

        var byAction = new java.util.HashMap<String, Long>();
        actions.forEach(row -> {
            assertThat(row.path("action").asText()).isNotBlank();
            assertThat(row.path("count").asLong()).isPositive();
            byAction.put(row.path("action").asText(), row.path("count").asLong());
        });
        // Los recuentos pueden ser mayores (otras clases también registran
        // eventos sobre este mismo contexto): lo que se exige es que la huella
        // esté y que no se pierda ninguna.
        assertThat(byAction).containsKeys("register", "login_failed");
        assertThat(byAction.get("login_failed")).isGreaterThanOrEqualTo(failedLogins);

        // El histograma va de más a menos: es lo que hace útil la lectura.
        for (int index = 1; index < actions.size(); index++) {
            assertThat(actions.get(index - 1).path("count").asLong())
                    .isGreaterThanOrEqualTo(actions.get(index).path("count").asLong());
        }
    }
}
