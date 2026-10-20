package com.serenity.forum.moderation;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Who may act on content that is not theirs (B-74, closes S-40).
 *
 * <p>Until 2.141.0 editing a stranger's message, closing a thread or marking a
 * solution were «the author or the staff» by role, while the permission
 * catalogue already carried {@code moderation.posts} for exactly that: taking
 * the key from a staff account removed the console doors but not the actions,
 * and granting it to a member opened the doors to actions the member could not
 * perform. Now the key is the single answer and the four services agree.</p>
 */
class ContentAuthorityTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";
    private static final String REVOKE = "{\"grants\":[{\"permission\":\"moderation.posts\",\"allowed\":false}]}";
    private static final String GRANT = "{\"grants\":[{\"permission\":\"moderation.posts\",\"allowed\":true}]}";
    private static final String CLOSE = "{\"sticky\":false,\"locked\":true}";

    @Test
    void theAuthorAlwaysActsOnTheirOwnContent() throws Exception {
        String author = registerNamed("autora_b74");
        String token = login(author, "Serenidad123");
        long threadId = createThread(token, "desahogo", "Mi propio hilo", "Lo escribí yo y lo corrijo yo.");
        long postId = firstPostId(threadId, token);

        putAs("/api/posts/" + postId, token, "{\"content\":\"Corregido por su autora, sin permiso alguno.\"}")
                .andExpect(status().isOk());
        putAs("/api/threads/" + threadId + "/tags", token, "{\"tags\":[\"ansiedad\"]}")
                .andExpect(status().isOk());
        // Closing a thread has no author to fall back on: it is moderation, and a member has none.
        postAs("/api/threads/" + threadId + "/moderate", token, CLOSE).andExpect(status().isForbidden());
    }

    @Test
    void staffWithoutTheKeyCanNoLongerTouchOthersContent() throws Exception {
        String author = registerNamed("vecina_b74");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThread(authorToken, "desahogo", "Hilo de otra persona",
                "Nadie debería tocarlo sin la clave.");
        long postId = firstPostId(threadId, authorToken);
        String admin = login("admin", DEMO_PASSWORD);
        String staff = login("EquipoSerenidad", DEMO_PASSWORD);

        putAs("/api/posts/" + postId, staff, "{\"content\":\"El equipo edita con la clave por defecto.\"}")
                .andExpect(status().isOk());

        putAs("/api/admin/users/EquipoSerenidad/permissions", admin, REVOKE).andExpect(status().isOk());
        try {
            long before = permissionRefusals();
            putAs("/api/posts/" + postId, staff, "{\"content\":\"Sin la clave ya no.\"}")
                    .andExpect(status().isForbidden());
            putAs("/api/threads/" + threadId + "/tags", staff, "{\"tags\":[\"ansiedad\"]}")
                    .andExpect(status().isForbidden());
            postAs("/api/threads/" + threadId + "/moderate", staff, CLOSE).andExpect(status().isForbidden());
            postAs("/api/threads/" + threadId + "/best-answer/" + postId, staff, "")
                    .andExpect(status().isForbidden());
            // Every refusal is witnessed like any other permission check (one row per actor and key per window).
            assertThat(permissionRefusals()).isGreaterThan(before);
            // The other keys of the role are untouched: the report queue still opens.
            getAs("/api/reports", staff).andExpect(status().isOk());
        } finally {
            putAs("/api/admin/users/EquipoSerenidad/permissions", admin, GRANT).andExpect(status().isOk());
        }
    }

    @Test
    void aMemberHoldingTheKeyModeratesContent() throws Exception {
        String author = registerNamed("autor_b74");
        String authorToken = login(author, "Serenidad123");
        long threadId = createThread(authorToken, "desahogo", "Hilo para delegar",
                "Una persona de confianza podrá moderarlo.");
        long postId = firstPostId(threadId, authorToken);
        String delegate = registerNamed("confianza_b74");
        String delegateToken = login(delegate, "Serenidad123");

        putAs("/api/posts/" + postId, delegateToken, "{\"content\":\"Todavía sin clave.\"}")
                .andExpect(status().isForbidden());

        putAs("/api/admin/users/" + delegate + "/permissions", login("admin", DEMO_PASSWORD), GRANT)
                .andExpect(status().isOk());

        putAs("/api/posts/" + postId, delegateToken,
                "{\"content\":\"Editado por la persona delegada.\",\"reason\":\"B-74\"}")
                .andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/moderate", delegateToken, CLOSE)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locked").value(true));
        postAs("/api/threads/" + threadId + "/best-answer/" + postId, delegateToken, "")
                .andExpect(status().isOk());
        // The key does not make them staff: sanctions stay out of reach.
        postAs("/api/moderation/users/" + author + "/mute", delegateToken, "{\"hours\":1,\"reason\":\"no\"}")
                .andExpect(status().isForbidden());
    }

    private long permissionRefusals() {
        return auditTrail.findAll().stream()
                .filter(entry -> com.serenity.forum.security.AuthRejectionAuditor.ACTION_PERMISSION_DENIED
                        .equals(entry.getAction()))
                .count();
    }

    private long firstPostId(long threadId, String token) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items").get(0)
                .path("id").asLong();
    }
}
