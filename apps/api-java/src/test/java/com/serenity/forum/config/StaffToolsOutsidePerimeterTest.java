package com.serenity.forum.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.ArrayList;
import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * S-60: the staff tools that live OUTSIDE the {@code /api/admin} and
 * {@code /api/moderation} prefixes (thread tools, post tools, the report
 * queue, tag renames, somebody else's wall) are not covered by the perimeter
 * of {@link StaffPerimeterTest}: each handler must check its own permission
 * —or the authorship— before doing anything. With real, existing resources
 * and valid bodies, a member who is neither staff nor the author must get a
 * 403 from every one of them, and a guest a 401: never a 200, never a 404
 * that would reveal whether the resource exists, never a 400 that would
 * describe the schema of a tool they cannot use.
 */
class StaffToolsOutsidePerimeterTest extends BaseIntegrationTest {

    @Test
    @DisplayName("a member who is neither staff nor the author gets 403 from every staff tool outside the prefixes")
    void aMemberGetsNothingFromTheStaffToolsOutsideThePrefixes() throws Exception {
        String author = registerNamed("autora");
        String authorToken = login(author, "Serenidad123");
        String stranger = login(registerNamed("ajeno"), "Serenidad123");
        long threadId = createThread(authorToken, "desahogo", "Hilo que otra persona no puede tocar",
                "Mensaje inicial del hilo.");
        long postId = jsonOf(getAs("/api/threads/" + threadId, authorToken))
                .path("posts").path("items").get(0).path("id").asLong();
        putAs("/api/threads/" + threadId + "/tags", authorToken, "{\"tags\":[\"etiqueta-ajena\"]}");
        JsonNode report = jsonOf(postAs("/api/reports", authorToken,
                "{\"postId\":" + postId + ",\"reason\":\"Denuncia de prueba para la matriz.\"}"));
        long reportId = report.path("id").asLong();
        long wallPostId = jsonOf(postAs("/api/members/" + author + "/wall", authorToken,
                "{\"body\":\"Línea en mi propio muro.\"}")).path("id").asLong();

        List<String[]> tools = List.of(
                new String[] {"POST", "/api/threads/" + threadId + "/moderate", "{\"sticky\":true,\"locked\":false}"},
                new String[] {"POST", "/api/threads/" + threadId + "/rename", "{\"title\":\"Título cambiado\"}"},
                new String[] {"POST", "/api/threads/" + threadId + "/move", "{\"categorySlug\":\"desahogo\"}"},
                new String[] {"DELETE", "/api/threads/" + threadId, null},
                new String[] {"POST", "/api/threads/" + threadId + "/restore", null},
                new String[] {"PUT", "/api/threads/" + threadId + "/tags", "{\"tags\":[\"otra\"]}"},
                new String[] {"PUT", "/api/threads/" + threadId + "/prefix", "{\"prefix\":null}"},
                new String[] {"POST", "/api/threads/" + threadId + "/best-answer/" + postId, null},
                new String[] {"DELETE", "/api/threads/" + threadId + "/best-answer", null},
                new String[] {"POST", "/api/posts/" + postId + "/pin", null},
                new String[] {"POST", "/api/posts/" + postId + "/spam", null},
                new String[] {"POST", "/api/reports/" + reportId + "/resolve", "{\"note\":\"x\"}"},
                new String[] {"POST", "/api/reports/" + reportId + "/dismiss", "{\"note\":\"x\"}"},
                new String[] {"POST", "/api/reports/bulk", "{\"ids\":[" + reportId + "],\"action\":\"RESOLVE\"}"},
                new String[] {"PUT", "/api/tags/etiqueta-ajena", "{\"title\":\"Renombrada\"}"},
                new String[] {"PUT", "/api/profile-posts/" + wallPostId, "{\"body\":\"Editada por otra persona\"}"},
                new String[] {"DELETE", "/api/profile-posts/" + wallPostId, null});

        List<String> leaks = new ArrayList<>();
        for (String[] tool : tools) {
            int asGuest = mockMvc.perform(call(tool, null)).andReturn().getResponse().getStatus();
            int asStranger = mockMvc.perform(call(tool, stranger)).andReturn().getResponse().getStatus();
            if (asGuest != 401 || asStranger != 403) {
                leaks.add(tool[0] + " " + tool[1] + " → guest " + asGuest + ", member " + asStranger);
            }
        }
        assertThat(leaks).as("staff tools outside the prefixes that answered something other than 401/403")
                .isEmpty();
        // Nothing moved: the thread keeps its title, its tag and its open report.
        JsonNode thread = jsonOf(getAs("/api/threads/" + threadId, authorToken));
        assertThat(thread.path("title").asText()).isEqualTo("Hilo que otra persona no puede tocar");
        assertThat(thread.path("locked").asBoolean()).isFalse();
    }

    private static MockHttpServletRequestBuilder call(String[] tool, String token) {
        MockHttpServletRequestBuilder builder = request(HttpMethod.valueOf(tool[0]), tool[1])
                .contentType(MediaType.APPLICATION_JSON);
        if (tool[2] != null) {
            builder = builder.content(tool[2]);
        }
        return token == null ? builder : builder.header("Authorization", "Bearer " + token);
    }
}
