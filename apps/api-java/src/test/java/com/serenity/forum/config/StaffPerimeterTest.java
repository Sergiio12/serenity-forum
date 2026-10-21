package com.serenity.forum.config;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * S-27: every route mapped under the staff prefixes answers 401 to a guest
 * and 403 to a member without grants, whatever the method. There is no role
 * rule at the perimeter (a permission can be delegated to a member), so this
 * is the proof that no handler forgot its granular check; the list comes
 * from the live mapping, so a console added tomorrow is covered the day it
 * is mapped.
 */
class StaffPerimeterTest extends BaseIntegrationTest {

    @Autowired
    private RequestMappingHandlerMapping handlerMapping;

    @Test
    void aMemberNeverReachesAStaffHandlerAndAGuestNeverLearnsOneExists() throws Exception {
        String member = login(registerNamed("perimetro"), "Serenidad123");
        List<String> routes = staffRoutes();
        assertThat(routes).hasSizeGreaterThan(40).anyMatch(route -> route.endsWith("/api/admin/site"))
                .anyMatch(route -> route.endsWith("/api/moderation/related/{username}"));

        List<String> leaks = new ArrayList<>();
        for (String route : routes) {
            String[] parts = route.split(" ", 2);
            int asGuest = mockMvc.perform(concrete(parts[0], parts[1], null)).andReturn().getResponse().getStatus();
            int asMember = mockMvc.perform(concrete(parts[0], parts[1], member)).andReturn().getResponse()
                    .getStatus();
            if (asGuest != 401 || asMember != 403) {
                leaks.add(route + " → guest " + asGuest + ", member " + asMember);
            }
        }
        assertThat(leaks).as("staff routes that answered something other than 401/403").isEmpty();
    }

    private List<String> staffRoutes() {
        List<String> routes = new ArrayList<>();
        for (Map.Entry<RequestMappingInfo, HandlerMethod> entry : handlerMapping.getHandlerMethods().entrySet()) {
            for (String pattern : entry.getKey().getPathPatternsCondition().getPatternValues()) {
                if (PublicRoutes.isStaffOnly(pattern)) {
                    for (RequestMethod method : entry.getKey().getMethodsCondition().getMethods()) {
                        routes.add(method.name() + " " + pattern);
                    }
                }
            }
        }
        return routes;
    }

    private static MockHttpServletRequestBuilder concrete(String method, String template, String token) {
        String path = template.replaceAll("\\{[^}]+}", "1");
        MockHttpServletRequestBuilder builder = request(org.springframework.http.HttpMethod.valueOf(method), path)
                .contentType(MediaType.APPLICATION_JSON).content("{}");
        return token == null ? builder : builder.header("Authorization", "Bearer " + token);
    }
}
