package com.serenity.forum.security;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * End to end, what a sanction closes and what it leaves open. The interface
 * shows a suspended member nothing but the gate, so the API has to agree with
 * it: reactions, follows, the public biography and the mood of the profile were
 * still writable with the session of a suspended account, and silence —which is
 * a narrower sanction— must not grow into one.
 */
class SuspendedMemberWriteFlowTest extends BaseIntegrationTest {

    private static final String PASSWORD = "Serenidad123";
    private static final String REASON = "publicar fuera de tema";
    private static final String FORUM = "desahogo";

    @Test
    void suspensionClosesTheWritesAndKeepsTheSanctionChannel() throws Exception {
        String member = registerNamed("suspendido");
        String author = registerNamed("autor");
        String token = login(member, PASSWORD);
        long threadId = createThread(login(author, PASSWORD), FORUM, "Hilo de otra cuenta", "Contenido del hilo.");
        long postId = firstPostOf(threadId);

        // Baseline: the very same call works before the sanction.
        postAs("/api/posts/" + postId + "/react", token, "{\"type\":\"LIKE\"}").andExpect(status().isOk());

        String admin = login("admin", "Serenidad2026");
        postAs("/api/moderation/users/" + member + "/ban", admin,
                "{\"reason\":\"" + REASON + "\",\"durationSeconds\":3600}")
                .andExpect(status().isOk());

        // The session survives the sanction: what refuses the write is the
        // sanction itself, not the authentication.
        String suspension = "Tu cuenta está suspendida. Motivo: " + REASON;
        postAs("/api/posts/" + postId + "/react", token, "{\"type\":\"LOVE\"}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value(suspension));
        postAs("/api/members/" + author + "/follow", token, null).andExpect(status().isForbidden());
        putAs("/api/members/me", token, "{\"bio\":\"Biografía escrita durante la suspensión.\"}")
                .andExpect(status().isForbidden());
        putAs("/api/mood/today", token, "{\"mood\":3,\"note\":\"nota\"}").andExpect(status().isForbidden());
        postAs("/api/threads/" + threadId + "/bookmark", token, null).andExpect(status().isForbidden());
        postAs("/api/members/" + author + "/wall", token, "{\"body\":\"Mensaje de muro.\"}")
                .andExpect(status().isForbidden());
        postAs("/api/threads/" + threadId + "/posts", token, "{\"content\":\"Respuesta.\"}")
                .andExpect(status().isForbidden());
        postAs("/api/categories/" + FORUM + "/threads", token,
                "{\"title\":\"Otro hilo\",\"content\":\"Contenido.\"}").andExpect(status().isForbidden());
        postAs("/api/moderation/users/" + author + "/ban", token,
                "{\"reason\":\"intento\",\"durationSeconds\":60}").andExpect(status().isForbidden());

        // What a suspended member keeps: the appeal, the reads, and the
        // account hygiene the shell of the application performs on its own.
        postAs("/api/appeals", token, "{\"message\":\"Apelo la suspensión impuesta por la prueba.\"}")
                .andExpect(status().isCreated());
        getAs("/api/auth/me", token).andExpect(status().isOk());
        postAs("/api/notifications/read-all", token, null).andExpect(status().isNoContent());

        // Lifting the sanction gives the writes back on the spot, with the same
        // session: no token rotation is involved.
        postAs("/api/moderation/users/" + member + "/unban", admin, null).andExpect(status().isOk());
        postAs("/api/posts/" + postId + "/react", token, "{\"type\":\"WOW\"}").andExpect(status().isOk());

        // Last, because it rotates the session and kills this token.
        postAs("/api/auth/change-password", token,
                "{\"currentPassword\":\"" + PASSWORD + "\",\"newPassword\":\"OtraClave2026\"}")
                .andExpect(status().isOk());
    }

    @Test
    void silenceStopsPublishingButNotTheRestOfTheWrites() throws Exception {
        String member = registerNamed("silenciado");
        String author = registerNamed("autorsil");
        String token = login(member, PASSWORD);
        long threadId = createThread(login(author, PASSWORD), FORUM, "Hilo del silencio", "Contenido del hilo.");
        long postId = firstPostOf(threadId);
        String admin = login("admin", "Serenidad2026");

        postAs("/api/moderation/users/" + member + "/mute", admin,
                "{\"reason\":\"tono en la conversación\",\"hours\":1}")
                .andExpect(status().isNoContent());

        // Publishing is what silence stops.
        postAs("/api/threads/" + threadId + "/posts", token, "{\"content\":\"Respuesta.\"}")
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("en silencio")));
        postAs("/api/members/" + author + "/wall", token, "{\"body\":\"Mensaje de muro.\"}")
                .andExpect(status().isForbidden());

        // Reacting, following and editing one's own profile are not publishing:
        // silence does not grow into a suspension.
        postAs("/api/posts/" + postId + "/react", token, "{\"type\":\"LIKE\"}").andExpect(status().isOk());
        postAs("/api/members/" + author + "/follow", token, null).andExpect(status().isCreated());
        putAs("/api/members/me", token, "{\"bio\":\"Biografía durante el silencio.\"}").andExpect(status().isOk());

        postAs("/api/moderation/users/" + member + "/unmute", admin, null).andExpect(status().isNoContent());
        postAs("/api/threads/" + threadId + "/posts", token, "{\"content\":\"Respuesta libre.\"}")
                .andExpect(status().isCreated());
    }

    /** Identifier of the first message of the thread, written by its author. */
    private long firstPostOf(long threadId) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, login("admin", "Serenidad2026")))
                .path("posts").path("items").path(0).path("id").asLong();
    }
}
