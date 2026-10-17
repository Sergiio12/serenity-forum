package com.serenity.forum.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import com.serenity.forum.support.BaseIntegrationTest;

/**
 * The live channel handshake end to end: session ↔ ticket, one use only,
 * and the session token on the URL no longer buys anything.
 */
class StreamTicketFlowTest extends BaseIntegrationTest {

    @Test
    void theStreamOnlyOpensWithAFreshSingleUseTicket() throws Exception {
        String member = registerNamed("oyente");
        String token = login(member, "Serenidad123");

        // the handshake itself requires a session
        postAs("/api/notifications/stream-ticket", null, null).andExpect(status().isUnauthorized());

        String ticket = jsonOf(postAs("/api/notifications/stream-ticket", token, null))
                .path("ticket").asText();
        assertThat(ticket).matches("[0-9a-f]{64}");

        // the fresh ticket opens the stream, which stays open (async)
        mockMvc.perform(get("/api/notifications/stream?ticket={ticket}", ticket))
                .andExpect(request().asyncStarted());

        // burned: the very same ticket gets a plain 401 on replay
        mockMvc.perform(get("/api/notifications/stream?ticket={ticket}", ticket))
                .andExpect(status().isUnauthorized());

        // the session token on the URL no longer opens anything
        mockMvc.perform(get("/api/notifications/stream?token={token}", token))
                .andExpect(status().isUnauthorized());

        // and neither does the bare address
        mockMvc.perform(get("/api/notifications/stream")).andExpect(status().isUnauthorized());
    }
}
