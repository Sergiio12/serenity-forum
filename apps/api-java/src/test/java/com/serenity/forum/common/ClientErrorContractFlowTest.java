package com.serenity.forum.common;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The contract of client errors: a request that is wrong on the caller's side
 * answers with its own 4xx —never a 500— and stays out of the system log, which
 * is reserved for server faults and security events.
 *
 * <p>Before this contract existed, Spring's request-processing exceptions fell
 * into the catch-all handler, so a missing query parameter, an {@code Accept}
 * the route could not satisfy or an anonymous call to a route about {@code me}
 * were answered with 500 *and* recorded as ERROR incidents: the technical
 * channel was full of noise produced by the clients themselves.
 */
class ClientErrorContractFlowTest extends BaseIntegrationTest {

    @Test
    void aMissingParameterIs400AndSaysWhichOne() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/auth/username-available"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.title").value("Bad Request"))
                .andReturn();

        assertThat(result.getResponse().getContentAsString())
                .as("el mensaje debe nombrar el parámetro que falta")
                .contains("username");
    }

    @Test
    void anUnacceptableFormatIs406NotA500() throws Exception {
        // The RSS route only produces XML: asking for JSON is the caller's
        // mistake, and it used to answer as a server error.
        mockMvc.perform(get("/api/feed/rss.xml").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isNotAcceptable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));

        // The same route still serves the feed to whoever asks for it in the
        // format it produces. (Worth writing down: `application/xml` is *not*
        // compatible with `application/rss+xml` in Spring's negotiation, only
        // `application/rss+xml` or a wildcard are.)
        mockMvc.perform(get("/api/feed/rss.xml").accept(MediaType.parseMediaType("application/rss+xml")))
                .andExpect(status().isOk());
    }

    @Test
    void anUnsupportedVerbIs405AndListsWhatIsAllowed() throws Exception {
        String token = login(registerNamed("verbo_raro"), "Serenidad123");

        // RFC 9110: a 405 must carry the Allow header. The route is one the
        // caller may reach (GET and PUT exist): a public GET-only route would
        // answer 401 first, because security runs before the dispatcher and
        // every verb but GET needs a session there.
        mockMvc.perform(withToken(post("/api/members/me/settings"), token))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(header().string("Allow", org.hamcrest.Matchers.containsString("GET")))
                .andExpect(header().string("Allow", org.hamcrest.Matchers.containsString("PUT")));
    }

    @Test
    void anUnsupportedBodyTypeIs415() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("identifier=admin&password=Serenidad2026"))
                .andExpect(status().isUnsupportedMediaType());
    }

    @Test
    void aMalformedBodyIs400() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{ esto no es json"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void anonymousAccessToRoutesAboutMeIs401NotA500() throws Exception {
        // The member prefix is public; the routes about the signed-in account
        // are not. Refusing them at the security layer also stops the
        // controllers from dereferencing a principal that does not exist.
        mockMvc.perform(get("/api/members/me/settings")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/members/me/ignored")).andExpect(status().isUnauthorized());
    }

    @Test
    void theSignedInMemberStillReadsTheirOwnData() throws Exception {
        String username = registerNamed("contrato_errores");
        String token = login(username, "Serenidad123");

        // Guard against the obvious regression of the rule above: locking the
        // anonymous caller out must not lock the owner out.
        getAs("/api/members/me/settings", token).andExpect(status().isOk());
        getAs("/api/members/me/ignored", token).andExpect(status().isOk());

        // The public member prefix stays public.
        mockMvc.perform(get("/api/members/" + username)).andExpect(status().isOk());
    }

    @Test
    void theProblemDocumentCarriesASingleTitle() throws Exception {
        String body = mockMvc.perform(get("/api/auth/username-available"))
                .andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsString();

        // The title used to be written twice —once by the builder, once as a
        // property— and the JSON went out with two "title" members, which
        // strict clients reject.
        assertThat(countOccurrences(body, "\"title\""))
                .as("el documento RFC 7807 no debe repetir claves: %s", body)
                .isEqualTo(1);
    }

    @Test
    void absurdPagingValuesAreClampedNeverA500() throws Exception {
        String admin = login("admin", "Serenidad2026");
        String member = login(registerNamed("paginador"), "Serenidad123");
        settleTechSignals();
        long before = techSignals.count("ERROR", "api");

        // A page number near 2^31 overflowed the offset Spring Data validates;
        // a zero or negative limit was an IllegalArgumentException. Both were
        // 500 and an ERROR incident produced by the client's own request.
        String hugePage = "?page=2147483647&size=100";
        for (String path : List.of("/api/whats-new", "/api/members", "/api/categories/desahogo/threads",
                "/api/tags/comunidad/threads", "/api/threads/1")) {
            getAs(path + hugePage, null).andExpect(status().isOk());
        }
        for (String path : List.of("/api/bookmarks", "/api/watched", "/api/notifications", "/api/conversations")) {
            getAs(path + hugePage, member).andExpect(status().isOk());
        }
        for (String path : List.of("/api/admin/audit", "/api/moderation/log", "/api/reports",
                "/api/moderation/bans", "/api/moderation/appeals", "/api/admin/records/deleted?entity=users&")) {
            getAs(path + (path.endsWith("&") ? hugePage.substring(1) : hugePage), admin)
                    .andExpect(status().isOk());
        }
        for (String path : List.of("/api/tags?limit=", "/api/tags/search?q=a&limit=", "/api/presence/online?limit=")) {
            for (String limit : List.of("-1", "0", "2147483647")) {
                getAs(path + limit, null).andExpect(status().isOk());
            }
        }
        // The cap is real: a thousand rows asked, at most the ceiling served.
        assertThat(jsonOf(getAs("/api/whats-new?size=1000", null)).path("size").asInt())
                .isEqualTo(Pagination.MAX_PAGE_SIZE);

        settleTechSignals();
        assertThat(techSignals.count("ERROR", "api"))
                .as("a page number or limit out of range is not a server fault")
                .isEqualTo(before);
    }

    @Test
    void clientErrorsNeverBecomeTechnicalSignals() throws Exception {
        String admin = login("admin", "Serenidad2026");
        settleTechSignals();
        long before = techSignals.count("ERROR", "api");

        mockMvc.perform(get("/api/auth/username-available")).andExpect(status().isBadRequest());
        // Ruta de administración sin el parámetro obligatorio: 400 para el
        // administrador legítimo, no un 500 registrado como incidente.
        getAs("/api/admin/records/changes", admin).andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/feed/rss.xml").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isNotAcceptable());
        mockMvc.perform(withToken(post("/api/members/me/settings"), login(registerNamed("ruido_cero"), "Serenidad123")))
                .andExpect(status().isMethodNotAllowed());

        // Se asienta la cola antes de comparar: sin esto, una señal todavía en
        // camino haría que la aserción pasara por la razón equivocada.
        settleTechSignals();
        assertThat(techSignals.count("ERROR", "api"))
                .as("un error del cliente no es un incidente del servidor")
                .isEqualTo(before);
    }

    @Test
    void securityRefusalsUseTheSameProblemDocument() throws Exception {
        // The entry point used to hand-roll the body: numeric title, no type, no
        // instance. Whoever consumes problems should not have to know which
        // layer refused the request.
        JsonNode unauthenticated = jsonOf(mockMvc.perform(get("/api/members/me/settings"))
                .andExpect(status().isUnauthorized()));
        assertThat(unauthenticated.path("type").asText()).isEqualTo("about:blank");
        assertThat(unauthenticated.path("title").asText()).isEqualTo("Unauthorized");
        assertThat(unauthenticated.path("status").asInt()).isEqualTo(401);
        assertThat(unauthenticated.path("detail").asText()).isEqualTo("No autenticado.");
        assertThat(unauthenticated.path("instance").asText()).isEqualTo("/api/members/me/settings");

        // Un miembro sin el permiso de moderación. Este 403 lo produce la capa de
        // permisos del dominio, no la cadena de filtros: desde que la observabilidad
        // técnica se fue, ya no queda ninguna regla de rol en las URLs, así que el
        // denegador de la cadena es una red de seguridad y no una ruta activa. Lo
        // que sí se puede y debe exigir es que el documento sea igual de válido.
        String member = login(registerNamed("sin_mando"), "Serenidad123");
        JsonNode forbidden = jsonOf(getAs("/api/admin/invites", member).andExpect(status().isForbidden()));
        assertThat(forbidden.path("type").asText()).isEqualTo("about:blank");
        assertThat(forbidden.path("title").asText()).isEqualTo("Forbidden");
        assertThat(forbidden.path("status").asInt()).isEqualTo(403);
        assertThat(forbidden.path("instance").asText()).isEqualTo("/api/admin/invites");
        assertThat(forbidden.path("detail").asText()).isNotBlank();
    }

    private static int countOccurrences(String text, String needle) {
        int count = 0;
        int index = text.indexOf(needle);
        while (index >= 0) {
            count++;
            index = text.indexOf(needle, index + needle.length());
        }
        return count;
    }
}
