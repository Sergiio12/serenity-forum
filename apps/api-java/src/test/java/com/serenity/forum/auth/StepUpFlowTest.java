package com.serenity.forum.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.security.StepUp;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

/**
 * S-56 / ADR 0044: the sensitive administrative actions need credentials
 * proven within the step-up window; an older session re-proves them in
 * place, with the password or a passkey, and nothing else is revoked.
 */
class StepUpFlowTest extends BaseIntegrationTest {

    private static final String STEP_UP_TYPE = "urn:serenity:problem:step-up-required";
    private static final String GRANT = "{\"grants\":[{\"permission\":\"moderation.reports\",\"allowed\":true}]}";
    private static final String ORIGIN = "http://localhost:4200";

    @Autowired
    private JwtService jwt;
    @Autowired
    private UserRepository users;

    @Test
    @DisplayName("a fresh session acts; an old one is asked to re-prove the password and then acts")
    void sensitiveActionsNeedARecentProofOfCredentials() throws Exception {
        String member = registerNamed("delegada");
        String fresh = login("admin", "Serenidad2026");
        putAs("/api/admin/users/" + member + "/permissions", fresh, GRANT).andExpect(status().isOk());

        String stale = staleAdminToken(false);
        // Reads stay open to the old session: only the marked writes step up.
        getAs("/api/admin/users/" + member + "/permissions", stale).andExpect(status().isOk());
        putAs("/api/admin/users/" + member + "/permissions", stale, GRANT)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        putAs("/api/admin/site", stale, "{\"registrationOpen\":false}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        deleteAs("/api/admin/users/" + member, stale)
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));

        // A wrong password is a rejected credential, not a step-up.
        postAs("/api/auth/reauth", stale, "{\"password\":\"Equivocada123\"}").andExpect(status().isUnauthorized());

        JsonNode renewed = jsonOf(postAs("/api/auth/reauth", stale, "{\"password\":\"Serenidad2026\"}")
                .andExpect(status().isOk()));
        String proven = renewed.path("token").asText();
        assertThat(proven).isNotBlank().isNotEqualTo(stale);
        putAs("/api/admin/users/" + member + "/permissions", proven, GRANT).andExpect(status().isOk());
        // The old session is still valid: re-proving revokes nothing.
        getAs("/api/auth/me", stale).andExpect(status().isOk());
        assertThat(auditTrail.findAll().stream()
                .anyMatch(entry -> "step_up".equals(entry.getAction()) && "admin".equals(entry.getActor()))).isTrue();
    }

    @Test
    @DisplayName("a remembered session stays remembered after re-proving")
    void aRememberedSessionKeepsItsLifetime() throws Exception {
        String stale = staleAdminToken(true);
        String proven = jsonOf(postAs("/api/auth/reauth", stale, "{\"password\":\"Serenidad2026\"}")
                .andExpect(status().isOk())).path("token").asText();
        JwtService.SessionClaims claims = jwt.parseClaims(proven).orElseThrow();
        assertThat(claims.remembered()).isTrue();
        assertThat(claims.issuedAt()).isAfter(Instant.now().minusSeconds(60));
    }

    @Test
    @DisplayName("a passkey re-proves the credentials too, and the challenge is single use")
    void aPasskeyReProvesTheCredentials() throws Exception {
        String username = registerNamed("llavera");
        String token = login(username, "Serenidad123");
        FakeAuthenticator authenticator = new FakeAuthenticator();
        JsonNode options = jsonOf(postAs("/api/auth/passkeys/options", token, "{}"));
        String rpId = options.path("rp").path("id").asText();
        postAs("/api/auth/passkeys", token, authenticator.registrationBody("Portátil", rpId,
                options.path("challenge").asText(), ORIGIN)).andExpect(status().isCreated());

        // Without a pending challenge there is nothing to answer.
        postAs("/api/auth/reauth/passkey", token, authenticator.assertionBody("-", rpId, "AAAA", ORIGIN))
                .andExpect(status().isBadRequest());

        JsonNode request = jsonOf(postAs("/api/auth/reauth/passkey/options", token, null)
                .andExpect(status().isOk()));
        String assertion = authenticator.assertionBody("-", rpId, request.path("challenge").asText(), ORIGIN);
        String proven = jsonOf(postAs("/api/auth/reauth/passkey", token, assertion)
                .andExpect(status().isOk())).path("token").asText();
        assertThat(jwt.parseClaims(proven)).isPresent();
        // Replay: the challenge died with the first answer.
        postAs("/api/auth/reauth/passkey", token, assertion).andExpect(status().isBadRequest());

        // No keys, no options.
        String other = login(registerNamed("sinllave"), "Serenidad123");
        postAs("/api/auth/reauth/passkey/options", other, null).andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("a stolen session cannot enrol or retire a second factor without the password (S-74)")
    void secondFactorChangesNeedARecentProofToo() throws Exception {
        String member = registerNamed("segunda");
        ForumUser user = users.findByUsername(member).orElseThrow();
        Instant issued = Instant.now().minus(StepUp.WINDOW).minus(Duration.ofMinutes(1));
        String stale = jwt.generateToken(member, "MEMBER", user.getTokenVersion(), false, issued);

        // Reads of the account stay open; every write that changes who can get in steps up.
        getAs("/api/auth/passkeys", stale).andExpect(status().isOk());
        postAs("/api/auth/2fa/setup", stale, null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        postAs("/api/auth/2fa/enable", stale, "{\"code\":\"123456\"}").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        postAs("/api/auth/2fa/disable", stale, "{\"code\":\"123456\"}").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        postAs("/api/auth/passkeys/options", stale, null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        postAs("/api/auth/passkeys", stale, "{}").andExpect(status().isForbidden())
                .andExpect(jsonPath("$.type").value(STEP_UP_TYPE));
        // Retiring a key already carries the password in the body: that is the proof, no second prompt.
        mockMvc.perform(withToken(delete("/api/auth/passkeys/1").contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"Serenidad123\"}"), stale)).andExpect(status().isNotFound());

        // The same person, after re-proving, enrols as before.
        String proven = jsonOf(postAs("/api/auth/reauth", stale, "{\"password\":\"Serenidad123\"}")
                .andExpect(status().isOk())).path("token").asText();
        postAs("/api/auth/2fa/setup", proven, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.secret").isNotEmpty());
    }

    /** A token signed for the administrator but issued before the window. */
    private String staleAdminToken(boolean remembered) throws Exception {
        ForumUser admin = users.findByUsername("admin").orElseThrow();
        Instant issued = Instant.now().minus(StepUp.WINDOW).minus(Duration.ofMinutes(1));
        String token = jwt.generateToken("admin", "ADMIN", admin.getTokenVersion(), remembered, issued);
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"admin\",\"password\":\"Serenidad2026\"}")).andExpect(status().isOk());
        return token;
    }
}
