package com.serenity.forum.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Passkeys as second factor (B-82, ADR 0043) with a software authenticator:
 * registration, the two-step sign-in, what a replay, a clone and a foreign
 * origin get, and retiring the key with the password.
 */
class PasskeyFlowTest extends BaseIntegrationTest {

    private static final String ORIGIN = "http://localhost:4200";
    private static final String PASSWORD = "Serenidad123";

    @Test
    void registerSignInAndRetireAPasskey() throws Exception {
        String username = registerNamed("llave");
        String token = login(username, PASSWORD);
        FakeAuthenticator authenticator = new FakeAuthenticator();

        // ── registration ──
        JsonNode options = jsonOf(postAs("/api/auth/passkeys/options", token, "{}").andExpect(status().isOk()));
        assertThat(options.path("rp").path("id").asText()).isEqualTo("localhost");
        assertThat(options.path("attestation").asText()).isEqualTo("none");
        assertThat(options.path("user").path("name").asText()).isEqualTo(username);
        assertThat(options.path("pubKeyCredParams")).hasSize(2);
        String rpId = options.path("rp").path("id").asText();
        String challenge = options.path("challenge").asText();

        JsonNode created = jsonOf(postAs("/api/auth/passkeys", token,
                authenticator.registrationBody("Portátil", rpId, challenge, ORIGIN)).andExpect(status().isCreated()));
        assertThat(created.path("label").asText()).isEqualTo("Portátil");
        assertThat(created.path("userVerified").asBoolean()).isTrue();
        assertThat(created.path("transports").asText()).isEqualTo("internal");
        long keyId = created.path("id").asLong();

        // Replaying the same registration: the challenge is gone.
        postAs("/api/auth/passkeys", token, authenticator.registrationBody("Otra", rpId, challenge, ORIGIN))
                .andExpect(status().isBadRequest());
        assertThat(jsonOf(getAs("/api/auth/passkeys", token))).hasSize(1);

        // ── sign-in now asks for the second factor and offers the key, not the code ──
        JsonNode step1 = jsonOf(mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"%s\",\"password\":\"%s\"}".formatted(username, PASSWORD)))
                .andExpect(status().isOk()));
        assertThat(step1.path("token").isNull()).isTrue();
        assertThat(step1.path("totpRequired").asBoolean()).isTrue();
        assertThat(step1.path("secondFactor").path("passkey").asBoolean()).isTrue();
        assertThat(step1.path("secondFactor").path("totp").asBoolean()).isFalse();
        String challengeToken = step1.path("challengeToken").asText();

        // The code path cannot answer a passkey-only challenge.
        mockMvc.perform(post("/api/auth/login/verify").contentType(MediaType.APPLICATION_JSON)
                .content("{\"challengeToken\":\"%s\",\"code\":\"123456\"}".formatted(challengeToken)))
                .andExpect(status().isUnauthorized());

        // Fresh challenge after the burnt one.
        challengeToken = challengeFor(username);
        JsonNode request = jsonOf(mockMvc.perform(post("/api/auth/login/passkey/options")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"challengeToken\":\"" + challengeToken + "\"}")).andExpect(status().isOk()));
        assertThat(request.path("rpId").asText()).isEqualTo(rpId);
        assertThat(request.path("allowCredentials").get(0).path("id").asText())
                .isEqualTo(authenticator.credentialIdBase64());
        String assertion = authenticator.assertionBody(challengeToken, rpId, request.path("challenge").asText(),
                ORIGIN);
        JsonNode session = jsonOf(mockMvc.perform(post("/api/auth/login/passkey")
                .contentType(MediaType.APPLICATION_JSON).content(assertion)).andExpect(status().isOk()));
        assertThat(session.path("token").asText()).isNotBlank();
        assertThat(session.path("user").path("username").asText()).isEqualTo(username);
        getAs("/api/auth/me", session.path("token").asText()).andExpect(status().isOk());
        assertThat(jsonOf(getAs("/api/auth/passkeys", token)).get(0).path("lastUsedAt").isNull()).isFalse();

    }

    @Test
    void replaysClonesAndPhishingPagesAreRefusedAndThePasswordRetiresTheKey() throws Exception {
        String username = registerNamed("llave");
        String token = login(username, PASSWORD);
        FakeAuthenticator authenticator = new FakeAuthenticator();
        long keyId = enrol(token, authenticator);
        String rpId = "localhost";

        String challengeToken = challengeFor(username);
        JsonNode request = jsonOf(mockMvc.perform(post("/api/auth/login/passkey/options")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"challengeToken\":\"" + challengeToken + "\"}")));
        String assertion = authenticator.assertionBody(challengeToken, rpId, request.path("challenge").asText(),
                ORIGIN);
        mockMvc.perform(post("/api/auth/login/passkey").contentType(MediaType.APPLICATION_JSON).content(assertion))
                .andExpect(status().isOk());

        // Replay of the very same assertion: the challenge was single use.
        mockMvc.perform(post("/api/auth/login/passkey").contentType(MediaType.APPLICATION_JSON).content(assertion))
                .andExpect(status().isBadRequest());

        // A clone whose counter did not move is refused and leaves a trail.
        challengeToken = challengeFor(username);
        request = jsonOf(mockMvc.perform(post("/api/auth/login/passkey/options")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"challengeToken\":\"" + challengeToken + "\"}")));
        authenticator.counter = 0;
        mockMvc.perform(post("/api/auth/login/passkey").contentType(MediaType.APPLICATION_JSON)
                .content(authenticator.assertionBody(challengeToken, rpId, request.path("challenge").asText(), ORIGIN)))
                .andExpect(status().isUnauthorized());
        assertThat(trail()).anySatisfy(line -> assertThat(line).contains("passkey_rejected").contains("clon"));

        // A phishing page: right key, wrong origin.
        authenticator.counter = 10;
        challengeToken = challengeFor(username);
        request = jsonOf(mockMvc.perform(post("/api/auth/login/passkey/options")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"challengeToken\":\"" + challengeToken + "\"}")));
        mockMvc.perform(post("/api/auth/login/passkey").contentType(MediaType.APPLICATION_JSON)
                .content(authenticator.assertionBody(challengeToken, rpId, request.path("challenge").asText(),
                        "https://foro-falso.example")))
                .andExpect(status().isUnauthorized());

        // ── retiring the key needs the password ──
        mockMvc.perform(withToken(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .delete("/api/auth/passkeys/" + keyId).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"equivocada\"}"), token)).andExpect(status().isBadRequest());
        mockMvc.perform(withToken(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .delete("/api/auth/passkeys/" + keyId).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"" + PASSWORD + "\"}"), token)).andExpect(status().isNoContent());
        assertThat(jsonOf(getAs("/api/auth/passkeys", token))).isEmpty();
        assertThat(login(username, PASSWORD)).isNotBlank();
        assertThat(trail()).anySatisfy(line -> assertThat(line).contains("passkey_added"))
                .anySatisfy(line -> assertThat(line).contains("passkey_removed"));
    }

    @Test
    void aForgedRegistrationIsRefusedWithoutDetail() throws Exception {
        String username = registerNamed("forja");
        String token = login(username, PASSWORD);
        FakeAuthenticator authenticator = new FakeAuthenticator();
        JsonNode options = jsonOf(postAs("/api/auth/passkeys/options", token, "{}"));
        String challenge = options.path("challenge").asText();

        // Another relying party's hash.
        postAs("/api/auth/passkeys", token, authenticator.registrationBody("x", "evil.example", challenge, ORIGIN))
                .andExpect(status().isBadRequest());
        // A challenge of the attacker's choosing.
        options = jsonOf(postAs("/api/auth/passkeys/options", token, "{}"));
        postAs("/api/auth/passkeys", token, authenticator.registrationBody("x", "localhost",
                FakeAuthenticator.b64("otro".getBytes(StandardCharsets.UTF_8)), ORIGIN))
                .andExpect(status().isBadRequest());
        // Garbage where the attestation should be.
        options = jsonOf(postAs("/api/auth/passkeys/options", token, "{}"));
        String garbage = "{\"label\":\"x\",\"credential\":{\"id\":\"AAAA\",\"type\":\"public-key\",\"response\":{"
                + "\"clientDataJSON\":\"" + FakeAuthenticator.b64(FakeAuthenticator.clientData("webauthn.create",
                options.path("challenge").asText(), ORIGIN)) + "\",\"attestationObject\":\"oWhhdXRoRGF0YUMBAgM\"}}}";
        JsonNode problem = jsonOf(postAs("/api/auth/passkeys", token, garbage).andExpect(status().isBadRequest()));
        assertThat(problem.path("detail").asText()).doesNotContain("CBOR").doesNotContain("rpIdHash");
        assertThat(jsonOf(getAs("/api/auth/passkeys", token))).isEmpty();
        assertThat(trail()).anySatisfy(line -> assertThat(line).contains("passkey_rejected"));
    }

    @Test
    void anAdministratorResetRemovesTheKeysToo() throws Exception {
        String username = registerNamed("reinicio");
        String token = login(username, PASSWORD);
        FakeAuthenticator authenticator = new FakeAuthenticator();
        JsonNode options = jsonOf(postAs("/api/auth/passkeys/options", token, "{}"));
        postAs("/api/auth/passkeys", token, authenticator.registrationBody("Móvil", options.path("rp").path("id")
                .asText(), options.path("challenge").asText(), ORIGIN)).andExpect(status().isCreated());

        String admin = login("admin", "Serenidad2026");
        deleteAs("/api/admin/users/" + username + "/second-factor", admin).andExpect(status().isNoContent());
        assertThat(login(username, PASSWORD)).isNotBlank();
        assertThat(jsonOf(getAs("/api/auth/passkeys", login(username, PASSWORD)))).isEmpty();
    }

    /** Registers the authenticator's key for the account and returns the row id. */
    private long enrol(String token, FakeAuthenticator authenticator) throws Exception {
        JsonNode options = jsonOf(postAs("/api/auth/passkeys/options", token, "{}"));
        JsonNode created = jsonOf(postAs("/api/auth/passkeys", token, authenticator.registrationBody("Portátil",
                options.path("rp").path("id").asText(), options.path("challenge").asText(), ORIGIN))
                .andExpect(status().isCreated()));
        return created.path("id").asLong();
    }

    private java.util.List<String> trail() {
        return auditTrail.findAll().stream().map(e -> e.getAction() + " " + e.getDetail()).toList();
    }

    private String challengeFor(String username) throws Exception {
        return jsonOf(mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"identifier\":\"%s\",\"password\":\"%s\"}".formatted(username, PASSWORD))))
                .path("challengeToken").asText();
    }
}
