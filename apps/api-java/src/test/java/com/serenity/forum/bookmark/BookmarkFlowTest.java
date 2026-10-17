package com.serenity.forum.bookmark;

import com.serenity.forum.support.BaseIntegrationTest;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Integration tests for thread bookmarks: toggle, viewer aware flag, private
 * lists and the trophy ranking endpoint.
 */
class BookmarkFlowTest extends BaseIntegrationTest {

    @Test
    void togglesBookmarksAndKeepsTheListPrivate() throws Exception {
        String owner = registerNamed("bmauthor");
        String ownerToken = login(owner, "Serenidad123");
        long threadId = createThread(ownerToken, "habitos", "Rutina de sueño para guardar",
                "Guardo esta rutina para revisarla cada semana.");
        String friend = registerNamed("bmfriend");
        String friendToken = login(friend, "Serenidad123");

        var first = jsonOf(postAs("/api/threads/" + threadId + "/bookmark", friendToken, null));
        assertThat(first.path("bookmarked").asBoolean()).isTrue();

        var detail = jsonOf(getAs("/api/threads/" + threadId, friendToken));
        assertThat(detail.path("bookmarked").asBoolean()).isTrue();
        var anonymous = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(anonymous.path("bookmarked").asBoolean()).isFalse();

        var list = jsonOf(getAs("/api/bookmarks", friendToken));
        assertThat(list.path("totalElements").asLong()).isEqualTo(1);
        assertThat(list.path("items").get(0).path("thread").path("id").asLong()).isEqualTo(threadId);
        assertThat(list.path("items").get(0).path("savedAt").isNull()).isFalse();

        var ownerList = jsonOf(getAs("/api/bookmarks", ownerToken));
        assertThat(ownerList.path("totalElements").asLong()).isZero();

        var second = jsonOf(postAs("/api/threads/" + threadId + "/bookmark", friendToken, null));
        assertThat(second.path("bookmarked").asBoolean()).isFalse();
        assertThat(jsonOf(getAs("/api/bookmarks", friendToken)).path("totalElements").asLong()).isZero();
    }

    @Test
    void anonymousMembersCannotSaveThreads() throws Exception {
        String owner = registerNamed("bmsolo");
        String ownerToken = login(owner, "Serenidad123");
        long threadId = createThread(ownerToken, "desahogo", "Hilo para marcar después",
                "Lo dejo aquí guardado para volver mañana.");

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/api/threads/" + threadId + "/bookmark"))
                .andExpect(status().isUnauthorized());

        var detail = jsonOf(getAs("/api/threads/" + threadId, null));
        assertThat(detail.path("bookmarked").asBoolean()).isFalse();
    }

    @Test
    void rankingOrdersMembersByTrophyPoints() throws Exception {
        String low = registerNamed("bmlow");
        String high = registerNamed("bmhigh");
        String highToken = login(high, "Serenidad123");
        createThread(highToken, "presentaciones", "Presentación para ganar puntos",
                "Publico por primera vez y gano mi trofeo de bienvenida.");

        var lowRank = jsonOf(getAs("/api/members/" + low + "/rank", null));
        var highRank = jsonOf(getAs("/api/members/" + high + "/rank", null));

        assertThat(lowRank.path("position").asLong()).isGreaterThanOrEqualTo(1);
        assertThat(highRank.path("position").asLong()).isLessThan(lowRank.path("position").asLong());
        assertThat(highRank.path("totalMembers").asLong()).isGreaterThanOrEqualTo(2);
        assertThat(highRank.path("points").asInt()).isGreaterThan(0);
        assertThat(highRank.path("pointsToNext").asInt()).isGreaterThanOrEqualTo(0);
        assertThat(highRank.path("title").asText()).isNotBlank();
    }

    @Test
    void announcedPositionMatchesTheRowInTheLeaderboard() throws Exception {
        // Two brand-new members tie on points; the earlier account ranks first
        // and the position each one is told is the row it occupies in the list.
        String first = registerNamed("tiefirst");
        String second = registerNamed("tiesecond");

        var firstRank = jsonOf(getAs("/api/members/" + first + "/rank", null));
        var secondRank = jsonOf(getAs("/api/members/" + second + "/rank", null));
        assertThat(secondRank.path("position").asLong()).isEqualTo(firstRank.path("position").asLong() + 1);

        // The shared test database holds every member the suite registered, so
        // the row is looked up on the page the announced position falls into.
        assertThat(leaderboardRow(first)).isEqualTo(firstRank.path("position").asInt());
        assertThat(leaderboardRow(second)).isEqualTo(secondRank.path("position").asInt());
    }

    /** 1-based row of the member in `/api/members?sort=points`, scanning page by page. */
    private int leaderboardRow(String username) throws Exception {
        int size = 100;
        for (int page = 0; ; page++) {
            var board = jsonOf(getAs("/api/members?page=" + page + "&size=" + size + "&sort=points", null));
            var items = board.path("items");
            for (int i = 0; i < items.size(); i++) {
                if (username.equals(items.get(i).path("username").asText())) {
                    return page * size + i + 1;
                }
            }
            if (items.size() < size) {
                return -1;
            }
        }
    }
}
