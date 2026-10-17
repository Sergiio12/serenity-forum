package com.serenity.forum.user;

import com.fasterxml.jackson.databind.JsonNode;
import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import java.time.YearMonth;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The monthly recognition endpoint counts only visible activity in the current
 * UTC month and keeps its public limit bounded.
 */
class MemberHighlightsFlowTest extends BaseIntegrationTest {

    @Test
    void recognisesVisibleCurrentMonthContributionsAndReturnsTheirBreakdown() throws Exception {
        String author = registerNamed("mesautor");
        String authorToken = login(author, "Serenidad123");
        long firstThread = createThread(authorToken, "desahogo", "Una aportación del mes",
                "Un primer mensaje visible.");
        createThread(authorToken, "desahogo", "Otra aportación del mes", "Un segundo mensaje visible.");
        long firstPost = starterPostOf(firstThread, authorToken);

        String voter = registerNamed("mesvotante");
        String voterToken = login(voter, "Serenidad123");
        postAs("/api/posts/" + firstPost + "/react", voterToken, "{\"type\":\"LOVE\"}")
                .andExpect(status().isOk());

        JsonNode response = jsonOf(mockMvc.perform(get("/api/members/highlights").param("limit", "12")));
        JsonNode highlight = null;
        for (JsonNode candidate : response) {
            if (author.equals(candidate.path("member").path("username").asText())) {
                highlight = candidate;
                break;
            }
        }
        assertThat(highlight).as("el autor nuevo aparece en destacados").isNotNull();
        assertThat(highlight.path("member").path("username").asText()).isEqualTo(author);
        assertThat(highlight.path("posts").asLong()).isEqualTo(2);
        assertThat(highlight.path("reactions").asLong()).isEqualTo(1);
        assertThat(highlight.path("score").asLong()).isEqualTo(7);
        assertThat(highlight.path("period").asText()).isEqualTo(YearMonth.now(ZoneOffset.UTC).toString());

        assertThat(response.size()).isLessThanOrEqualTo(12);

        JsonNode scoped = jsonOf(mockMvc.perform(get("/api/members/highlights")
                .param("limit", "12").param("category", "desahogo")));
        assertThat(scoped.findValues("username")).extracting(JsonNode::asText).contains(author);
        mockMvc.perform(get("/api/members/highlights").param("category", "apoyo"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/members/highlights").param("category", "no-existe"))
                .andExpect(status().isNotFound());

        JsonNode bounded = jsonOf(mockMvc.perform(get("/api/members/highlights").param("limit", "9999")));
        assertThat(bounded.size()).isLessThanOrEqualTo(12);
    }

    private long starterPostOf(long threadId, String token) throws Exception {
        return jsonOf(getAs("/api/threads/" + threadId, token)).path("posts").path("items").get(0).path("id")
                .asLong();
    }
}
