package com.serenity.forum.conversation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The older-message cursor must preserve both order and private membership. */
class ConversationHistoryFlowTest extends BaseIntegrationTest {

    @Test
    void pagesBackwardsWithoutDuplicatesAndDoesNotExposeHistoryToOutsiders() throws Exception {
        String host = registerNamed("historyhost");
        String hostToken = login(host, "Serenidad123");
        String guest = registerNamed("historyguest");
        String outsiderToken = register("historyoutsider");
        var created = jsonOf(postAs("/api/conversations", hostToken, """
                {"title":"Una historia larga","recipients":["%s"],"message":"Mensaje 1"}
                """.formatted(guest)).andExpect(status().isCreated()));
        String ref = created.path("publicKey").asText();
        long first = created.path("messages").get(0).path("id").asLong();
        for (int i = 2; i <= 6; i++) {
            postAs("/api/conversations/" + ref + "/messages", hostToken,
                    "{\"body\":\"Mensaje " + i + "\"}").andExpect(status().isOk());
        }
        var detail = jsonOf(getAs("/api/conversations/" + ref, hostToken));
        long sixth = detail.path("messages").get(5).path("id").asLong();

        var page1 = jsonOf(getAs("/api/conversations/" + ref + "/messages?before=" + sixth + "&size=2", hostToken)
                .andExpect(status().isOk()));
        assertThat(page1.path("messages")).hasSize(2);
        assertThat(page1.path("messages").get(0).path("body").asText()).isEqualTo("Mensaje 4");
        assertThat(page1.path("messages").get(1).path("body").asText()).isEqualTo("Mensaje 5");
        assertThat(page1.path("hasMore").asBoolean()).isTrue();

        // A new reply does not shift the next older page or duplicate anything.
        postAs("/api/conversations/" + ref + "/messages", hostToken, "{\"body\":\"Mensaje 7\"}")
                .andExpect(status().isOk());
        long cursor = page1.path("messages").get(0).path("id").asLong();
        var page2 = jsonOf(getAs("/api/conversations/" + ref + "/messages?before=" + cursor + "&size=2", hostToken));
        assertThat(page2.path("messages").get(0).path("body").asText()).isEqualTo("Mensaje 2");
        assertThat(page2.path("messages").get(1).path("body").asText()).isEqualTo("Mensaje 3");
        assertThat(page2.path("hasMore").asBoolean()).isTrue();
        cursor = page2.path("messages").get(0).path("id").asLong();
        var last = jsonOf(getAs("/api/conversations/" + ref + "/messages?before=" + cursor + "&size=2", hostToken));
        assertThat(last.path("messages")).hasSize(1);
        assertThat(last.path("messages").get(0).path("id").asLong()).isEqualTo(first);
        assertThat(last.path("hasMore").asBoolean()).isFalse();
        var empty = jsonOf(getAs("/api/conversations/" + ref + "/messages?before=" + first, hostToken));
        assertThat(empty.path("messages")).isEmpty();
        assertThat(empty.path("hasMore").asBoolean()).isFalse();

        var minimum = jsonOf(getAs("/api/conversations/" + ref + "/messages?before=" + sixth + "&size=0", hostToken));
        assertThat(minimum.path("messages")).hasSize(1);
        getAs("/api/conversations/" + ref + "/messages?before=0", hostToken).andExpect(status().isBadRequest());
        getAs("/api/conversations/" + ref + "/messages?before=" + sixth, outsiderToken)
                .andExpect(status().isNotFound());
    }

    @Test
    void aFormerParticipantCannotPageIntoMessagesWrittenAfterLeaving() throws Exception {
        String leaver = registerNamed("historyleaver");
        String leaverToken = login(leaver, "Serenidad123");
        String stayer = registerNamed("historystayer");
        String stayerToken = login(stayer, "Serenidad123");
        String ref = jsonOf(postAs("/api/conversations", leaverToken, """
                {"title":"Antes de irme","recipients":["%s"],"message":"Este sí puedo leerlo."}
                """.formatted(stayer))).path("publicKey").asText();
        postAs("/api/conversations/" + ref + "/leave", leaverToken, null).andExpect(status().isNoContent());
        Thread.sleep(5);
        postAs("/api/conversations/" + ref + "/messages", stayerToken, "{\"body\":\"Mensaje posterior y privado.\"}")
                .andExpect(status().isOk());

        // Even a cursor beyond the newest id cannot bypass the departure cutoff.
        var frozen = jsonOf(getAs("/api/conversations/" + ref + "/messages?before=" + Long.MAX_VALUE, leaverToken));
        assertThat(frozen.path("messages")).hasSize(1);
        assertThat(frozen.toString()).contains("Este sí puedo leerlo.").doesNotContain("Mensaje posterior");
        var active = jsonOf(getAs("/api/conversations/" + ref + "/messages?before=" + Long.MAX_VALUE, stayerToken));
        assertThat(active.path("messages")).hasSize(2);
        assertThat(active.toString()).contains("Mensaje posterior");
    }
}
