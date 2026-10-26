package com.serenity.forum.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

/**
 * S-62: the routes {@code PublicRoutes.isPublic} opens to a guest reach their
 * handler without a principal. A handler there that dereferences the
 * principal without a null guard would answer {@code 500} — a stack trace in
 * the log on every anonymous hit and a trivial way to make noise. Walking the
 * live mapping, every public route (with path variables filled in and a body
 * where one is required) must answer a deliberate status: never a {@code 5xx},
 * and a {@code 401} only where the handler itself asks for a credential (the
 * SSE stream, which opens with a one-time ticket because EventSource cannot
 * send a header).
 */
class AnonymousReadPerimeterTest extends BaseIntegrationTest {

    /** Open at the perimeter, but its handler demands a stream ticket: 401 is its deliberate answer. */
    private static final String TICKET_ROUTE = "GET /api/notifications/stream";

    @Autowired
    private RequestMappingHandlerMapping handlerMapping;

    @Test
    void noPublicRouteBreaksWhenNobodyIsSignedIn() throws Exception {
        List<String> routes = publicRoutes();
        assertThat(routes).hasSizeGreaterThan(40)
                .contains("GET /api/threads/{id}", "GET /api/members/{username}", "GET /api/events/{ref}",
                        "GET /api/posts/{id}/location", "POST /api/auth/login");

        List<String> crashes = new ArrayList<>();
        Map<Integer, Integer> statuses = new TreeMap<>();
        for (String route : routes) {
            String[] parts = route.split(" ", 2);
            int status = mockMvc.perform(request(HttpMethod.valueOf(parts[0]), parts[1].replaceAll("\\{[^}]+}", "1"))
                    .contentType("application/json").content("{}")).andReturn().getResponse().getStatus();
            statuses.merge(status, 1, Integer::sum);
            if (status >= 500 || (status == 401 && !route.equals(TICKET_ROUTE))) {
                crashes.add(route + " → " + status);
            }
        }
        // The map of statuses is the evidence of what a guest gets: 200/404
        // for reads, 400/422 where the empty body is refused, never 5xx.
        assertThat(crashes).as("public routes that failed for a guest (" + statuses + ")").isEmpty();
        assertThat(statuses.getOrDefault(401, 0)).as("only the ticketed stream answers 401").isEqualTo(1);
        assertThat(statuses.getOrDefault(200, 0)).isGreaterThan(10);
    }

    private List<String> publicRoutes() {
        List<String> routes = new ArrayList<>();
        for (Map.Entry<RequestMappingInfo, HandlerMethod> entry : handlerMapping.getHandlerMethods().entrySet()) {
            for (String pattern : entry.getKey().getPathPatternsCondition().getPatternValues()) {
                for (RequestMethod method : entry.getKey().getMethodsCondition().getMethods()) {
                    if (PublicRoutes.isPublic(method.name(), pattern)) {
                        routes.add(method.name() + " " + pattern);
                    }
                }
            }
        }
        return routes;
    }
}
