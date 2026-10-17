package com.serenity.forum.mood;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import com.serenity.forum.support.BaseIntegrationTest;
import com.serenity.forum.user.UserRepository;

/**
 * The private mood journal: daily check-in, streaks and strict privacy.
 */
class MoodFlowTest extends BaseIntegrationTest {

    @Autowired
    private MoodEntryRepository moodRepository;

    @Autowired
    private UserRepository userRepository;

    @Test
    void savesUpdatesAndCountsStreaksPrivately() throws Exception {
        String memberName = registerNamed("mooduser");
        String member = login(memberName, "Serenidad123");

        // journal starts empty
        var empty = jsonOf(getAs("/api/mood/me", member));
        assertThat(empty.path("today").isNull()).isTrue();
        assertThat(empty.path("streak").asInt()).isZero();

        // first check-in
        putAs("/api/mood/today", member, "{\"mood\":4,\"note\":\"Día tranquilo.\"}")
                .andExpect(status().isOk());
        var afterSave = jsonOf(getAs("/api/mood/me", member));
        assertThat(afterSave.path("today").path("mood").asInt()).isEqualTo(4);
        assertThat(afterSave.path("today").path("note").asText()).isEqualTo("Día tranquilo.");
        assertThat(afterSave.path("streak").asInt()).isEqualTo(1);
        assertThat(afterSave.path("longest").asInt()).isEqualTo(1);

        // updating today replaces the entry instead of duplicating it
        putAs("/api/mood/today", member, "{\"mood\":2}").andExpect(status().isOk());
        var afterUpdate = jsonOf(getAs("/api/mood/me", member));
        assertThat(afterUpdate.path("today").path("mood").asInt()).isEqualTo(2);
        assertThat(afterUpdate.path("today").path("note").isNull()).isTrue();

        // yesterday already logged: the streak grows to 2
        Long userId = userRepository.findByUsername(memberName).orElseThrow().getId();
        moodRepository.save(new MoodEntry(
                userRepository.findByUsername(memberName).orElseThrow(),
                LocalDate.now().minusDays(1), 3, null));

        var withYesterday = jsonOf(getAs("/api/mood/me", member));
        assertThat(withYesterday.path("streak").asInt()).isEqualTo(2);
        assertThat(withYesterday.path("longest").asInt()).isEqualTo(2);
        assertThat(withYesterday.path("recent").size()).isEqualTo(2);

        // out-of-scale moods are rejected
        putAs("/api/mood/today", member, "{\"mood\":9}").andExpect(status().isBadRequest());
    }

    @Test
    void journalsAreStrictlyPrivate() throws Exception {
        String owner = registerNamed("moodowner");
        String ownerToken = login(owner, "Serenidad123");
        String other = registerNamed("moodother");
        String otherToken = login(other, "Serenidad123");

        putAs("/api/mood/today", ownerToken, "{\"mood\":1,\"note\":\"Duro.\"}")
                .andExpect(status().isOk());

        // the other member's journal is empty: nothing leaks
        var stranger = jsonOf(getAs("/api/mood/me", otherToken));
        assertThat(stranger.path("today").isNull()).isTrue();
        assertThat(stranger.path("recent").size()).isZero();

        // and the API requires authentication
        getAs("/api/mood/me", null).andExpect(status().isUnauthorized());
        putAs("/api/mood/today", null, "{\"mood\":3}").andExpect(status().isUnauthorized());
    }
}
