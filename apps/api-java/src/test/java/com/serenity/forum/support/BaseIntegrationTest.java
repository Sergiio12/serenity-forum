package com.serenity.forum.support;

import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Base class for API integration tests: shared MockMvc helpers and auth utilities.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@org.springframework.context.annotation.Import(TestObservabilityConfig.class)
public abstract class BaseIntegrationTest {

    private static final AtomicInteger SEQUENCE = new AtomicInteger();

    @Autowired
    protected MockMvc mockMvc;

    @Autowired
    protected ObjectMapper objectMapper;

    /**
     * What the application tried to send to the external audit service.
     *
     * <p>The technical incidents are no longer readable over HTTP — that is the
     * whole point of moving them out — so tests observe the emission instead. It
     * is also the more honest observation: it tests the decision the application
     * makes, not the storage that now belongs to somebody else.
     */
    @Autowired
    protected TechSignalRecorder techSignals;

    /**
     * The security trail, for tests that assert on what was recorded.
     *
     * <p>The event journal used to be this window, and it is gone: it was a mirror
     * of this table and of {@code moderation_log} that nothing read. {@code audit_log}
     * is the canonical copy, so it is what a test should be looking at —asserting
     * against a duplicate proves the duplicate was written, not that the fact was
     * recorded.
     *
     * <p>The correlation identifier of a request is not a column here. It travels
     * in the detail as {@code rid=…}, which is why the assertions below search the
     * text rather than a field.
     */
    @Autowired
    protected com.serenity.forum.access.AuditEntryRepository auditTrail;

    @Autowired
    protected com.serenity.forum.observability.TechSignalEmitter techSignalEmitter;

    /**
     * Waits for the emission queue to drain.
     *
     * <p>Necessary before asserting that something was <em>not</em> reported.
     * {@code emit} puts the signal on the queue synchronously, but the worker
     * delivers it on its own thread: reading the recorder straight after the
     * request would miss a signal still in flight and the assertion would pass
     * for the wrong reason.
     */
    protected void settleTechSignals() throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5_000;
        while (techSignalEmitter.pendingCount() > 0) {
            if (System.currentTimeMillis() > deadline) {
                throw new AssertionError("la cola de señales técnicas no se vació: quedan "
                        + techSignalEmitter.pendingCount());
            }
            Thread.sleep(10);
        }
    }

    /**
     * Registers a fresh member with a unique username and returns their bearer token.
     */
    protected String register(String name) throws Exception {
        String username = name + SEQUENCE.incrementAndGet();
        String body = """
                {"ageConfirmed":true,"username":"%s","email":"%s@test.local","password":"Serenidad123"}
                """.formatted(username, username);
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andReturn();
        assertThat(result.getResponse().getStatus()).as("register %s", username).isEqualTo(201);
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }

    /**
     * Posts a raw registration body and returns the raw result, for tests of
     * the registration rules themselves (invites, passwords, rate limits).
     */
    protected org.springframework.test.web.servlet.MvcResult registerRaw(String jsonBody) throws Exception {
        return mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(jsonBody))
                .andReturn();
    }

    /**
     * Registers a fresh member and returns the generated username.
     */
    protected String registerNamed(String prefix) throws Exception {
        String username = prefix + SEQUENCE.incrementAndGet();
        String body = """
                {"ageConfirmed":true,"username":"%s","email":"%s@test.local","password":"Serenidad123"}
                """.formatted(username, username);
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();
        assertThat(objectMapper.readTree(result.getResponse().getContentAsString()).path("user")
                .path("username").asText()).isEqualTo(username);
        return username;
    }

    /**
     * Logs a member in by username and returns their bearer token.
     */
    protected String login(String username, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"%s\",\"password\":\"%s\"}".formatted(username, password)))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }

    /**
     * Performs an authenticated GET request.
     */
    protected ResultActions getAs(String uri, String token) throws Exception {
        return mockMvc.perform(withToken(get(uri), token));
    }

    /**
     * Performs an authenticated POST request with an optional JSON body.
     */
    protected ResultActions postAs(String uri, String token, String jsonBody) throws Exception {
        MockHttpServletRequestBuilder request = post(uri).contentType(MediaType.APPLICATION_JSON);
        if (jsonBody != null) {
            request.content(jsonBody);
        }
        return mockMvc.perform(withToken(request, token));
    }

    /**
     * Performs an authenticated PUT request with a JSON body.
     */
    protected ResultActions putAs(String uri, String token, String jsonBody) throws Exception {
        return mockMvc.perform(withToken(put(uri).contentType(MediaType.APPLICATION_JSON).content(jsonBody), token));
    }

    /**
     * Performs an authenticated DELETE request.
     */
    protected ResultActions deleteAs(String uri, String token) throws Exception {
        return mockMvc.perform(withToken(delete(uri), token));
    }

    /**
     * Parses the JSON response of a result.
     */
    protected JsonNode jsonOf(ResultActions actions) throws Exception {
        MvcResult result = actions.andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    /**
     * Creates a thread on behalf of a member and returns its id.
     */
    protected long createThread(String token, String categorySlug, String title, String content) throws Exception {
        String body = """
                {"title":"%s","content":"%s"}
                """.formatted(title, content);
        JsonNode response = jsonOf(postAs("/api/categories/" + categorySlug + "/threads", token, body));
        return response.path("id").asLong();
    }

    /**
     * Attaches the bearer token to a request built by the test itself, for the
     * cases the helpers above do not cover (a custom {@code Accept}, a verb the
     * helpers do not expose).
     */
    protected MockHttpServletRequestBuilder withToken(MockHttpServletRequestBuilder request, String token) {
        return request.header("Authorization", "Bearer " + token);
    }
}
