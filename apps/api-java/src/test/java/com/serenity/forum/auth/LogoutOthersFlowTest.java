package com.serenity.forum.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * S-59: «close the other sessions» keeps the caller signed in, so it is a
 * step-up action; every other token dies and the fresh one works.
 */
class LogoutOthersFlowTest extends BaseIntegrationTest {

    private static final String STEP_UP_TYPE = "urn:serenity:problem:step-up-required";

    @Autowired
    private JwtService jwt;
    @Autowired
    private UserRepository users;

    @Test
    @DisplayName("a fresh session evicts the others and keeps a working token; an old one must re-prove first")
    void closingTheOtherSessionsIsAStepUpAction() throws Exception {
        String username = registerNamed("dos_moviles");
        String phone = login(username, "Serenidad123");
        String laptop = login(username, "Serenidad123");
        ForumUser user = users.findByUsername(username).orElseThrow();
        String stale = StaleTokens.of(jwt, user);

        postAs("/api/auth/logout-others", stale, "{}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        // Nothing happened: every session is still alive.
        getAs("/api/auth/me", phone).andExpect(status().isOk());
        getAs("/api/auth/me", laptop).andExpect(status().isOk());

        JsonNode answer = jsonOf(postAs("/api/auth/logout-others", laptop, "{}").andExpect(status().isOk()));
        String kept = answer.path("token").asText();
        assertThat(kept).isNotBlank().isNotEqualTo(laptop);
        assertThat(answer.path("user").path("username").asText()).isEqualTo(username);

        getAs("/api/auth/me", kept).andExpect(status().isOk());
        getAs("/api/auth/me", phone).andExpect(status().isUnauthorized());
        getAs("/api/auth/me", laptop).andExpect(status().isUnauthorized());
        getAs("/api/auth/me", stale).andExpect(status().isUnauthorized());
        assertThat(auditTrail.findAll().stream()
                .anyMatch(entry -> "sessions_revoked_others".equals(entry.getAction())
                        && username.equals(entry.getActor()))).isTrue();
    }
}
