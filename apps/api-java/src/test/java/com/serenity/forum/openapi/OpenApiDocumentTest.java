package com.serenity.forum.openapi;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The generated contract: public, complete (every mapped route under /api
 * appears once), faithful in the parts a client generator reads (parameters,
 * bodies, statuses, schemas) and internally consistent (no dangling $ref).
 */
class OpenApiDocumentTest extends BaseIntegrationTest {

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping handlerMapping;

    private JsonNode document;

    @BeforeEach
    void loadDocument() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/openapi.json"))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(result.getResponse().getContentType()).startsWith("application/json");
        assertThat(result.getResponse().getHeader("Cache-Control")).contains("max-age=300");
        document = objectMapper.readTree(result.getResponse().getContentAsString());
    }

    @Test
    void describesEveryMappedRouteExactlyOnce() {
        assertThat(document.path("openapi").asText()).isEqualTo("3.0.3");
        assertThat(document.path("info").path("title").asText()).isEqualTo("Serenity Forum API");
        assertThat(document.path("info").path("version").asText()).isNotBlank();

        Set<String> expected = new HashSet<>();
        for (Map.Entry<RequestMappingInfo, HandlerMethod> entry : handlerMapping.getHandlerMethods().entrySet()) {
            for (String pattern : entry.getKey().getPathPatternsCondition().getPatternValues()) {
                if (pattern.startsWith("/api/")) {
                    entry.getKey().getMethodsCondition().getMethods()
                            .forEach(method -> expected.add(method.name().toLowerCase() + " " + pattern));
                }
            }
        }
        Set<String> documented = new HashSet<>();
        document.path("paths").fields().forEachRemaining(path -> path.getValue().fieldNames()
                .forEachRemaining(method -> documented.add(method + " " + path.getKey())));
        assertThat(documented).containsExactlyInAnyOrderElementsOf(expected);
        assertThat(documented).contains("get /api/threads/{id}", "post /api/auth/login", "get /api/metrics",
                "get /api/openapi.json");

        Set<String> operationIds = new HashSet<>();
        document.path("paths").forEach(path -> path.forEach(operation -> {
            assertThat(operationIds.add(operation.path("operationId").asText())).as("operationId repetido").isTrue();
            assertThat(operation.path("tags")).hasSize(1);
            assertThat(operation.path("responses").path("default").path("content")
                    .path("application/problem+json").path("schema").path("$ref").asText())
                    .isEqualTo("#/components/schemas/ProblemDetail");
        }));
    }

    @Test
    void readsParametersBodiesAndStatusesFromTheHandlers() {
        JsonNode thread = document.path("paths").path("/api/threads/{id}").path("get");
        assertThat(thread.path("tags").get(0).asText()).isEqualTo("Thread");
        JsonNode id = thread.path("parameters").get(0);
        assertThat(id.path("name").asText()).isEqualTo("id");
        assertThat(id.path("in").asText()).isEqualTo("path");
        assertThat(id.path("required").asBoolean()).isTrue();
        assertThat(id.path("schema").path("type").asText()).isEqualTo("string");
        assertThat(thread.path("responses").path("200").path("content").path("application/json")
                .path("schema").path("$ref").asText()).startsWith("#/components/schemas/");

        JsonNode listing = document.path("paths").path("/api/categories/{slug}/threads").path("get");
        List<String> names = new ArrayList<>();
        listing.path("parameters").forEach(parameter -> names.add(parameter.path("name").asText()));
        assertThat(names).containsExactly("slug", "page", "size", "sort", "prefix");
        listing.path("parameters").forEach(parameter -> {
            String name = parameter.path("name").asText();
            assertThat(parameter.path("in").asText()).isEqualTo("slug".equals(name) ? "path" : "query");
            assertThat(parameter.path("required").asBoolean()).isEqualTo("slug".equals(name));
            if ("page".equals(name)) {
                assertThat(parameter.path("schema").path("type").asText()).isEqualTo("integer");
                assertThat(parameter.path("schema").path("default").asText()).isEqualTo("0");
            }
        });

        JsonNode login = document.path("paths").path("/api/auth/login").path("post");
        JsonNode loginBody = login.path("requestBody");
        assertThat(loginBody.path("required").asBoolean()).isTrue();
        String ref = loginBody.path("content").path("application/json").path("schema").path("$ref").asText();
        assertThat(ref).isEqualTo("#/components/schemas/LoginRequest");
        JsonNode loginSchema = document.path("components").path("schemas").path("LoginRequest");
        assertThat(loginSchema.path("required")).extracting(JsonNode::asText).containsExactly("identifier", "password");
        assertThat(loginSchema.path("properties").path("identifier").path("maxLength").asInt()).isEqualTo(120);
        assertThat(login.path("responses").path("200").path("content").path("application/json").path("schema")
                .path("$ref").asText()).isEqualTo("#/components/schemas/AuthResponse");

        JsonNode avatar = document.path("paths").path("/api/members/me/avatar").path("put");
        assertThat(avatar.path("requestBody").path("content").has("multipart/form-data")).isTrue();

        JsonNode stream = document.path("paths").path("/api/notifications/stream").path("get");
        assertThat(stream.path("responses").path("200").path("content").has("text/event-stream")).isTrue();
    }

    @Test
    void marksNoContentPublicityAndGenericPagesFaithfully() {
        JsonNode schemas = document.path("components").path("schemas");

        // A @ResponseStatus(NO_CONTENT) handler answers 204 without a body.
        JsonNode leave = document.path("paths").path("/api/conversations/{id}/leave").path("post");
        assertThat(leave.path("responses").has("204")).isTrue();
        assertThat(leave.path("responses").path("204").has("content")).isFalse();

        // Public routes carry an empty security list; the rest inherit bearerAuth.
        assertThat(document.path("security").get(0).has("bearerAuth")).isTrue();
        assertThat(document.path("paths").path("/api/health").path("get").path("security")).isEmpty();
        assertThat(document.path("paths").path("/api/threads/{id}").path("get").has("security")).isTrue();
        assertThat(document.path("paths").path("/api/members/me").path("put").has("security")).isFalse();
        assertThat(document.path("paths").path("/api/auth/login").path("post").path("security")).isEmpty();

        // The health answer and a page of threads come out as named schemas.
        assertThat(schemas.path("HealthResponse").path("properties").path("status").path("type").asText())
                .isEqualTo("string");
        JsonNode page = schemas.path("PageResponseThreadListItemDto");
        assertThat(page.path("properties").path("items").path("type").asText()).isEqualTo("array");
        assertThat(page.path("properties").path("items").path("items").path("$ref").asText())
                .isEqualTo("#/components/schemas/ThreadListItemDto");
        assertThat(page.path("properties").path("totalElements").path("format").asText()).isEqualTo("int64");
        assertThat(page.path("required")).extracting(JsonNode::asText).contains("page", "size");

        // A computed @JsonProperty on a record method is a property too.
        assertThat(schemas.path("ModerationOverviewDto").path("properties").has("pending")).isTrue();

        // Every $ref in the document points at a schema that exists.
        Set<String> refs = new HashSet<>();
        collectRefs(document, refs);
        assertThat(refs).isNotEmpty();
        for (String name : refs) {
            assertThat(schemas.has(name)).as("$ref %s", name).isTrue();
        }
    }

    private static void collectRefs(JsonNode node, Set<String> into) {
        if (node.has("$ref")) {
            into.add(node.path("$ref").asText().replace("#/components/schemas/", ""));
        }
        node.forEach(child -> collectRefs(child, into));
    }
}
