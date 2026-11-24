package com.serenity.forum.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.support.MailRecorder;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

/**
 * B-84: a sign-in from an address the account never used warns its owner, in
 * the bell and in the security trail; a known address stays silent.
 */
class NewAddressAlertTest extends BaseIntegrationTest {

    private static final String HOME = "198.51.100.10";
    private static final String ELSEWHERE = "203.0.113.9";

    @Autowired
    private MailRecorder outbox;

    @Test
    @DisplayName("the first sign-in and the usual address are silent; a new address rings the bell once per address")
    void aSignInFromANewAddressWarnsTheOwner() throws Exception {
        String username = registerNamed("viajera");
        String address = username + "@test.local";

        // Registration leaves no login history: the first sign-in cannot be "new".
        String token = loginFrom(username, HOME);
        assertThat(securityNotices(token)).isZero();
        loginFrom(username, HOME);
        assertThat(securityNotices(token)).isZero();
        outbox.clear();

        String abroad = loginFrom(username, ELSEWHERE);
        assertThat(securityNotices(abroad)).isEqualTo(1);
        JsonNode notice = jsonOf(getAs("/api/notifications", abroad)).path("items").get(0);
        assertThat(notice.path("type").asText()).isEqualTo("SECURITY");
        assertThat(notice.path("message").asText()).contains(ELSEWHERE).contains("cierra las demás sesiones");
        assertThat(notice.path("actorUsername").isNull()).as("no actor: the notice comes from the forum").isTrue();
        assertThat(outbox.sentTo(address)).hasSize(1);
        assertThat(outbox.sentTo(address).get(0).subject()).contains("Nuevo inicio de sesión");
        assertThat(outbox.sentTo(address).get(0).text()).contains(ELSEWHERE).contains("UTC")
                .contains("cierra las demás sesiones desde Ajustes");
        var trail = auditTrail.findAll().stream()
                .filter(entry -> "login_new_address".equals(entry.getAction()))
                .filter(entry -> username.equals(entry.getActor()))
                .toList();
        assertThat(trail).hasSize(1);
        // The trail outlives the 90-day login history: it keeps the network, not the address (S-90).
        assertThat(trail.get(0).getDetail()).contains("203.0.113.0/24").doesNotContain(ELSEWHERE);

        // The address is now known: coming back from it says nothing more.
        loginFrom(username, ELSEWHERE);
        loginFrom(username, HOME);
        assertThat(securityNotices(token)).isEqualTo(1);
        assertThat(outbox.sentTo(address)).hasSize(1);
    }

    private String loginFrom(String username, String address) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .with(request -> {
                            request.setRemoteAddr(address);
                            return request;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"%s\",\"password\":\"Serenidad123\"}".formatted(username)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }

    private long securityNotices(String token) throws Exception {
        JsonNode page = jsonOf(getAs("/api/notifications", token));
        long count = 0;
        for (JsonNode item : page.path("items")) {
            if ("SECURITY".equals(item.path("type").asText())) {
                count++;
            }
        }
        return count;
    }
}
