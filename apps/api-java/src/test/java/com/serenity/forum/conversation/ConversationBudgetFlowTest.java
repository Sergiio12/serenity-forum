package com.serenity.forum.conversation;

import com.serenity.forum.security.PostingRateGuard;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Opening a conversation rings the bell of members who never chose to talk
 * to the sender, so it has an hourly budget of its own, apart from the one
 * replies spend (S-110).
 */
class ConversationBudgetFlowTest extends BaseIntegrationTest {

    @Test
    @DisplayName("an account opens ten conversations an hour and keeps replying to the existing ones")
    void anAccountOpensTenConversationsAnHourAndKeepsReplying() throws Exception {
        String senderToken = login(registerNamed("dmopener"), "Serenidad123");
        long firstConversation = 0;
        for (int i = 0; i < PostingRateGuard.CONVERSATIONS_PER_HOUR; i++) {
            String recipient = registerNamed("dmtarget" + i);
            var created = jsonOf(postAs("/api/conversations", senderToken, """
                    {"title":"Charla %d","recipients":["%s"],"message":"Hola, te escribo por primera vez."}"""
                    .formatted(i, recipient)).andExpect(status().isCreated()));
            if (i == 0) {
                firstConversation = created.path("id").asLong();
            }
        }

        String oneMore = registerNamed("dmtargetmore");
        postAs("/api/conversations", senderToken, """
                {"title":"Una más","recipients":["%s"],"message":"Hola, te escribo por primera vez."}"""
                .formatted(oneMore))
                .andExpect(status().isTooManyRequests());

        // The conversations already open are not affected: replies have their own budget.
        postAs("/api/conversations/" + firstConversation + "/messages", senderToken,
                "{\"body\":\"Sigo aquí, en la charla que ya teníamos.\"}")
                .andExpect(status().isOk());
    }
}
