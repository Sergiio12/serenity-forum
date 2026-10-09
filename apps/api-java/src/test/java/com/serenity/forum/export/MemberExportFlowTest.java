package com.serenity.forum.export;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A member downloads everything they gave the board, and only that: their
 * own words, settings and diary; never the other side of a conversation.
 * The download is rate limited per account and leaves a trail.
 */
class MemberExportFlowTest extends BaseIntegrationTest {

    @Test
    void theExportHoldsTheMembersOwnWordsAndNothingFromAnybodyElse() throws Exception {
        String username = registerNamed("quien_exporta");
        String token = login(username, "Password123");
        String otherName = registerNamed("quien_responde");
        String otherToken = login(otherName, "Password123");

        long threadId = createThread(token, "ansiedad", "Mi hilo exportable", "Primer mensaje propio.");
        postAs("/api/threads/" + threadId + "/posts", otherToken, """
                {"content":"Respuesta ajena que no debe salir en la exportación."}
                """).andExpect(status().isCreated());
        postAs("/api/members/" + otherName + "/wall", token, """
                {"body":"Un saludo en tu muro."}
                """).andExpect(status().isCreated());
        putAs("/api/mood/today", token, """
                {"mood":4,"note":"Día tranquilo."}
                """).andExpect(status().isOk());
        postAs("/api/threads/" + threadId + "/bookmark", token, "").andExpect(status().isOk());
        postAs("/api/conversations", token, """
                {"title":"Hola","recipients":["%s"],"message":"Mensaje privado mío."}
                """.formatted(otherName)).andExpect(status().isCreated());

        MvcResult result = getAs("/api/members/me/export", token)
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andReturn();
        assertThat(result.getResponse().getHeader("Content-Disposition"))
                .startsWith("attachment").contains("serenity-" + username + "-");
        JsonNode export = objectMapper.readTree(result.getResponse().getContentAsString());

        assertThat(export.path("format").asText()).isEqualTo("serenity-member-export/1");
        assertThat(export.path("profile").path("username").asText()).isEqualTo(username);
        assertThat(export.path("profile").path("email").asText()).isEqualTo(username + "@test.local");
        assertThat(export.path("settings").has("dmPolicy")).isTrue();
        assertThat(texts(export, "threads", "title")).containsExactly("Mi hilo exportable");
        assertThat(texts(export, "posts", "content")).containsExactly("Primer mensaje propio.");
        assertThat(texts(export, "wallPosts", "body")).containsExactly("Un saludo en tu muro.");
        assertThat(texts(export, "wallPosts", "wallOf")).containsExactly(otherName);
        assertThat(texts(export, "privateMessages", "body")).containsExactly("Mensaje privado mío.");
        assertThat(texts(export, "moodEntries", "note")).containsExactly("Día tranquilo.");
        assertThat(texts(export, "bookmarks", "threadTitle")).containsExactly("Mi hilo exportable");
        assertThat(export.path("posts").path("count").asInt()).isEqualTo(1);
        assertThat(export.path("posts").path("truncated").asBoolean()).isFalse();
        assertThat(result.getResponse().getContentAsString()).doesNotContain("Respuesta ajena");

        // The other member's export only carries their own reply.
        JsonNode other = jsonOf(getAs("/api/members/me/export", otherToken).andExpect(status().isOk()));
        assertThat(texts(other, "posts", "content"))
                .containsExactly("Respuesta ajena que no debe salir en la exportación.");
        assertThat(other.path("privateMessages").path("count").asInt()).isZero();
        assertThat(other.path("threads").path("count").asInt()).isZero();
    }

    @Test
    void theDownloadIsRateLimitedPerAccountAndLeavesATrail() throws Exception {
        String username = registerNamed("quien_insiste");
        String token = login(username, "Password123");

        for (int attempt = 0; attempt < MemberExportService.EXPORTS_PER_DAY; attempt++) {
            getAs("/api/members/me/export", token).andExpect(status().isOk());
        }
        // The refusal says when to come back: a day-long window, in seconds,
        // never zero (RFC 6585 Retry-After).
        String retryAfter = getAs("/api/members/me/export", token).andExpect(status().isTooManyRequests())
                .andReturn().getResponse().getHeader("Retry-After");
        assertThat(Long.parseLong(retryAfter)).isBetween(1L, 24L * 3600);

        List<String> actions = new ArrayList<>();
        auditTrail.findAll().stream()
                .filter(entry -> username.equals(entry.getActor()))
                .forEach(entry -> actions.add(entry.getAction()));
        assertThat(actions).filteredOn("data_exported"::equals).hasSize(MemberExportService.EXPORTS_PER_DAY);
    }

    @Test
    void theExportNeedsASession() throws Exception {
        getAs("/api/members/me/export", null).andExpect(status().isUnauthorized());
    }

    private static List<String> texts(JsonNode export, String section, String field) {
        List<String> values = new ArrayList<>();
        export.path(section).path("items").forEach(item -> values.add(item.path(field).asText()));
        return values;
    }
}
