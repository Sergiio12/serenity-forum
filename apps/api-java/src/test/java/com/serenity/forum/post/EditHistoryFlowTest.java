package com.serenity.forum.post;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for the edit history: revisions are recorded on every
 * edit, listed newest first and readable and restorable only by the author of
 * the message or the staff.
 */
class EditHistoryFlowTest extends BaseIntegrationTest {

    private static final String DEMO_PASSWORD = "Serenidad2026";

    @Test
    void editingRecordsRevisionsAndRestoreBringsTheOldContentBack() throws Exception {
        String author = registerNamed("writer");
        String token = login(author, "Serenidad123");
        long threadId = createThread(token, "autoestima", "Hilo para editar con calma",
                "Esta es la redacción original del mensaje");
        long postId = firstPostId(threadId, token);

        // First edit with a public reason.
        putAs("/api/posts/" + postId, token,
                "{\"content\":\"Esta es la redacción corregida del mensaje\",\"reason\":\"Corregidas las palabras\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.editCount").value(1))
                .andExpect(jsonPath("$.editReason").value("Corregidas las palabras"));

        var history = getAs("/api/posts/" + postId + "/edit-history", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
        long revisionId = jsonOf(history).get(0).path("id").asLong();
        String strangerToken = login(registerNamed("reader"), "Serenidad123");

        // A stranger cannot restore; the author can, and the old content returns.
        postAs("/api/posts/" + postId + "/edit-history/" + revisionId + "/restore", strangerToken, null)
                .andExpect(status().isForbidden());

        // Reading what the message said before is reserved to the author and the staff.
        getAs("/api/posts/" + postId + "/edit-history", strangerToken).andExpect(status().isForbidden());
        getAs("/api/posts/" + postId + "/edit-history", demoToken("EquipoSerenidad"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));

        postAs("/api/posts/" + postId + "/edit-history/" + revisionId + "/restore", token, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("Esta es la redacción original del mensaje"))
                .andExpect(jsonPath("$.editCount").value(2))
                .andExpect(jsonPath("$.editReason").value("Restauración de una edición anterior"));

        getAs("/api/posts/" + postId + "/edit-history", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        // A restoration is an edit (S-115): the word filters read the restored
        // text, and a silenced member cannot put anything back.
        String admin = login("admin", "Serenidad2026");
        long filterId = jsonOf(postAs("/api/admin/word-filters", admin,
                "{\"pattern\":\"redacción original\",\"action\":\"BLOCK\"}").andExpect(status().isCreated()))
                .path("id").asLong();
        try {
            long latestRevision = jsonOf(getAs("/api/posts/" + postId + "/edit-history", token))
                    .get(0).path("id").asLong();
            postAs("/api/posts/" + postId + "/edit-history/" + revisionId + "/restore", token, null)
                    .andExpect(status().isBadRequest());
            getAs("/api/posts/" + postId + "/edit-history", token).andExpect(jsonPath("$.length()").value(2));
            assertThat(latestRevision).isPositive();
        } finally {
            deleteAs("/api/admin/word-filters/" + filterId, admin).andExpect(status().isNoContent());
        }
        postAs("/api/moderation/users/" + author + "/mute", admin, "{\"hours\":1,\"reason\":\"Prueba\"}")
                .andExpect(status().isNoContent());
        postAs("/api/posts/" + postId + "/edit-history/" + revisionId + "/restore", token, null)
                .andExpect(status().isForbidden());

        // An unknown message simply has no revisions.
        getAs("/api/posts/999999/edit-history", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void editingWithoutReasonKeepsTheCounterNullFree() throws Exception {
        String author = registerNamed("silent");
        String token = login(author, "Serenidad123");
        long threadId = createThread(token, "habitos", "Ediciones sin motivo",
                "Edito el mensaje sin declarar un motivo esta vez");
        long postId = firstPostId(threadId, token);

        putAs("/api/posts/" + postId, token, "{\"content\":\"Edito el mensaje sin declarar motivo alguno\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.editCount").value(1))
                .andExpect(jsonPath("$.editReason").doesNotExist());

        getAs("/api/posts/" + postId + "/edit-history", token)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].editReason").doesNotExist())
                .andExpect(jsonPath("$[0].editor.username").value(author));
    }

    private String demoToken(String username) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identifier\":\"" + username + "\",\"password\":\"" + DEMO_PASSWORD + "\"}"))
                .andExpect(status().isOk()).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).path("token").asText();
    }

    private long firstPostId(long threadId, String token) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items").get(0)
                .path("id").asLong();
    }
}
