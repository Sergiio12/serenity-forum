package com.serenity.forum.security;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The brute-force guard counts attempts per address. While the forwarded header
 * was believed, one header per request bought a fresh budget and the guard was
 * decoration: fourteen attempts from a single connection, none rejected. The
 * deployment under test declares no proxy in front, so the address is the TCP
 * peer and rotating the header changes nothing.
 */
@TestPropertySource(properties = "serenity.security.login-attempts=3")
class LoginRateLimitBypassTest extends BaseIntegrationTest {

    @Test
    void rotatingForwardedHeadersDoesNotRefreshTheAttemptBudget() throws Exception {
        String username = registerNamed("rotando");

        attempt(username, "198.51.100.1").andExpect(status().isUnauthorized());
        attempt(username, "198.51.100.2").andExpect(status().isUnauthorized());
        attempt(username, "198.51.100.3").andExpect(status().isUnauthorized());

        // Fourth attempt, fourth header: the wall is the same one, and it
        // says how long it stands (the login window, in seconds).
        String retryAfter = attempt(username, "198.51.100.99").andExpect(status().isTooManyRequests())
                .andReturn().getResponse().getHeader("Retry-After");
        assertThat(Long.parseLong(retryAfter)).isBetween(1L, 15L * 60);
    }

    @Test
    void theSameBudgetAppliesWithoutAnyForwardedHeader() throws Exception {
        String username = registerNamed("sincabecera");

        attempt(username, null).andExpect(status().isUnauthorized());
        attempt(username, null).andExpect(status().isUnauthorized());
        attempt(username, null).andExpect(status().isUnauthorized());
        attempt(username, null).andExpect(status().isTooManyRequests());
    }

    private ResultActions attempt(String identifier, String forwarded) throws Exception {
        var request = post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"" + identifier + "\",\"password\":\"ClaveErronea123\"}");
        if (forwarded != null) {
            request = request.header("X-Forwarded-For", forwarded);
        }
        return mockMvc.perform(request);
    }
}
