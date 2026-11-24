package com.serenity.forum.ignore;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Tenth pass of the security review (S-31): ignoring somebody has to mean
 * what the README promises — "cannot interact with you" — and not only "I do
 * not see their posts". Private conversations, the wall and the bell are the
 * three ways an ignored member could still reach the person who ignored them.
 */
class IgnoreReachFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";

    @Test
    void anIgnoredMemberCannotReachTheIgnorerAnyWay() throws Exception {
        String calm = registerNamed("tranquila");
        String calmToken = login(calm, PASSWORD);
        String noisy = registerNamed("insistente");
        String noisyToken = login(noisy, PASSWORD);

        // Before ignoring: a conversation exists and the bell rang once.
        long conversationId = jsonOf(postAs("/api/conversations", noisyToken, conversation(calm, "Hola")))
                .path("id").asLong();
        postAs("/api/members/" + calm + "/follow", noisyToken, "{}").andExpect(status().isCreated());
        assertThat(followerNames(calm)).contains(noisy);
        long unreadBefore = unread(calmToken);
        assertThat(unreadBefore).isGreaterThanOrEqualTo(1);

        putAs("/api/members/" + noisy + "/ignore", calmToken, "{}").andExpect(status().isNoContent());

        // No new conversation, no reply in the old one, no wall post; the
        // refusal reads like a privacy setting, not like "you are ignored".
        postAs("/api/conversations", noisyToken, conversation(calm, "Otra vez"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value(calm + " no acepta conversaciones privadas."));
        postAs("/api/conversations/" + conversationId + "/messages", noisyToken, "{\"body\":\"¿Sigues ahí?\"}")
                .andExpect(status().isForbidden());
        postAs("/api/members/" + calm + "/wall", noisyToken, "{\"body\":\"Te escribo igual\"}")
                .andExpect(status().isForbidden());
        // A mention in a public thread is still written, but the bell stays quiet.
        createThread(noisyToken, "ansiedad", "Un hilo cualquiera", "Oye @" + calm + ", mira esto.");
        assertThat(unread(calmToken)).isEqualTo(unreadBefore);

        // Nor a comment under the ignorer's words, wherever they wrote them (S-35):
        // on their own wall or on a third member's.
        long ownPost = jsonOf(postAs("/api/members/" + calm + "/wall", calmToken, "{\"body\":\"Hoy mejor.\"}"))
                .path("id").asLong();
        String third = registerNamed("tercera");
        long awayPost = jsonOf(postAs("/api/members/" + third + "/wall", calmToken, "{\"body\":\"Un abrazo.\"}"))
                .path("id").asLong();
        for (long postId : new long[] {ownPost, awayPost}) {
            postAs("/api/profile-posts/" + postId + "/comments", noisyToken, "{\"body\":\"Yo también.\"}")
                    .andExpect(status().isForbidden());
        }
        // The ignorer's wall is closed to the ignored member even under somebody else's post.
        String thirdToken = login(third, PASSWORD);
        long guestPost = jsonOf(postAs("/api/members/" + calm + "/wall", thirdToken, "{\"body\":\"Ánimo.\"}"))
                .path("id").asLong();
        postAs("/api/profile-posts/" + guestPost + "/comments", noisyToken, "{\"body\":\"Y yo.\"}")
                .andExpect(status().isForbidden());
        postAs("/api/profile-posts/" + guestPost + "/comments", thirdToken, "{\"body\":\"Gracias.\"}")
                .andExpect(status().isCreated());

        // Nor stand in the follower list (S-88): the follow made before ignoring is gone
        // and a new one is refused with the generic text; a third member still can.
        assertThat(followerNames(calm)).doesNotContain(noisy);
        postAs("/api/members/" + calm + "/follow", noisyToken, "{}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("No puedes seguir a este miembro."));
        postAs("/api/members/" + calm + "/follow", thirdToken, "{}").andExpect(status().isCreated());
        assertThat(followerNames(calm)).contains(third).doesNotContain(noisy);

        // The person who ignores keeps every freedom, including writing first.
        postAs("/api/conversations/" + conversationId + "/messages", calmToken, "{\"body\":\"Prefiero no seguir.\"}")
                .andExpect(status().isOk());

        // Undoing the ignore reopens the door.
        deleteAs("/api/members/" + noisy + "/ignore", calmToken).andExpect(status().isNoContent());
        postAs("/api/conversations/" + conversationId + "/messages", noisyToken, "{\"body\":\"Gracias.\"}")
                .andExpect(status().isOk());
    }

    private static String conversation(String recipient, String message) {
        return "{\"title\":\"Asunto de prueba\",\"recipients\":[\"" + recipient + "\"],"
                + "\"message\":\"" + message + "\"}";
    }

    private List<String> followerNames(String username) throws Exception {
        List<String> names = new ArrayList<>();
        jsonOf(mockMvc.perform(get("/api/members/" + username + "/followers"))).path("items")
                .forEach(card -> names.add(card.path("username").asText()));
        return names;
    }

    private long unread(String token) throws Exception {
        JsonNode node = jsonOf(getAs("/api/notifications/unread-count", token));
        return node.path("count").asLong();
    }
}
