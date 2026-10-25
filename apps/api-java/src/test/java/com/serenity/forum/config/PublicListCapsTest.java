package com.serenity.forum.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.MethodParameter;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * S-63: every public GET route that lets the caller choose how much to read
 * ({@code size}, {@code limit}, {@code windowDays}…) must keep its own cap,
 * whatever the caller asks for. Without a session there is no rate limit per
 * account, so an unbounded {@code ?size=1000000} would be the cheapest way to
 * make the database work for free. The list comes from the live mapping and
 * the parameter names from the handler signatures, so a route added tomorrow
 * is covered the day it is mapped. The answer to an absurd figure may be a
 * {@code 400} or a silently clamped page; never a {@code 5xx} and never more
 * than {@value #CAP} elements.
 */
class PublicListCapsTest extends BaseIntegrationTest {

    /** The largest page any public read hands out (Pagination clamps at 100). */
    private static final int CAP = 100;
    private static final Set<String> SIZING_PARAMS = Set.of("size", "limit", "windowDays", "days", "count", "max");
    private static final String[] ABSURD = {"1000000", "2147483647", "0", "-5"};

    @Autowired
    private RequestMappingHandlerMapping handlerMapping;

    @Test
    void noPublicReadHandsOutMoreThanItsCapWhateverTheCallerAsks() throws Exception {
        // Real resources behind the path variables, so every route runs its query.
        String author = registerNamed("tope");
        String token = login(author, "Serenidad123");
        long threadId = createThread(token, "desahogo", "Hilo para medir los topes", "Un mensaje cualquiera.");
        putAs("/api/threads/" + threadId + "/tags", token, "{\"tags\":[\"topes\"]}");
        Map<String, String> variables = Map.of("categorySlug", "desahogo", "slug", "topes", "username", author,
                "id", String.valueOf(threadId), "ref", String.valueOf(threadId), "postId", "1");

        List<String[]> reads = publicSizedReads(variables);
        assertThat(reads).hasSizeGreaterThan(8)
                .anyMatch(read -> read[0].equals("/api/members") && read[1].equals("size"))
                .anyMatch(read -> read[0].equals("/api/members/highlights") && read[1].equals("limit"))
                .anyMatch(read -> read[0].equals("/api/presence/online") && read[1].equals("limit"));

        List<String> leaks = new ArrayList<>();
        List<String> notFound = new ArrayList<>();
        for (String[] read : reads) {
            for (String value : ABSURD) {
                MockHttpServletResponse response = mockMvc.perform(get(read[0]).param(read[1], value))
                        .andReturn().getResponse();
                int status = response.getStatus();
                if (status >= 500) {
                    leaks.add(read[0] + "?" + read[1] + "=" + value + " → " + status);
                } else if (status == 404) {
                    notFound.add(read[0]);
                } else if (status == 200) {
                    int handed = elements(response.getContentAsString());
                    if (handed > CAP) {
                        leaks.add(read[0] + "?" + read[1] + "=" + value + " → " + handed + " elements");
                    }
                }
            }
        }
        assertThat(leaks).as("public reads that broke or overflowed on an absurd size").isEmpty();
        assertThat(notFound).as("reads whose path variables did not resolve, so their cap went untested").isEmpty();
    }

    /** How many elements a JSON answer carries: the array itself, or the page's items and declared size. */
    private int elements(String json) throws Exception {
        if (json.isBlank()) {
            return 0;
        }
        JsonNode body = objectMapper.readTree(json);
        if (body.isArray()) {
            return body.size();
        }
        // A page, or a detail that embeds one (a thread carries its posts page).
        JsonNode page = body.has("items") ? body : body.path("posts");
        int items = page.path("items").isArray() ? page.path("items").size() : 0;
        return Math.max(items, page.path("size").asInt(0));
    }

    private static String concrete(String pattern, Map<String, String> variables) {
        // The forum's own {slug} comes first; the bare {slug} left over is a tag's.
        String path = pattern.replace("/categories/{slug}", "/categories/" + variables.get("categorySlug"));
        for (Map.Entry<String, String> variable : variables.entrySet()) {
            path = path.replace("{" + variable.getKey() + "}", variable.getValue());
        }
        return path;
    }

    /** Public GET routes paired with each of their sizing parameters, path variables filled in. */
    private List<String[]> publicSizedReads(Map<String, String> variables) {
        List<String[]> reads = new ArrayList<>();
        for (Map.Entry<RequestMappingInfo, HandlerMethod> entry : handlerMapping.getHandlerMethods().entrySet()) {
            if (!entry.getKey().getMethodsCondition().getMethods().contains(RequestMethod.GET)) {
                continue;
            }
            for (String pattern : entry.getKey().getPathPatternsCondition().getPatternValues()) {
                if (!PublicRoutes.isPublic("GET", pattern)) {
                    continue;
                }
                for (MethodParameter parameter : entry.getValue().getMethodParameters()) {
                    parameter.initParameterNameDiscovery(
                            new org.springframework.core.DefaultParameterNameDiscoverer());
                    RequestParam annotation = parameter.getParameterAnnotation(RequestParam.class);
                    if (annotation == null) {
                        continue;
                    }
                    String name = annotation.name().isEmpty() ? annotation.value() : annotation.name();
                    if (name.isEmpty()) {
                        name = parameter.getParameterName();
                    }
                    if (name != null && SIZING_PARAMS.contains(name)) {
                        reads.add(new String[] {concrete(pattern, variables), name});
                    }
                }
            }
        }
        return reads;
    }
}
