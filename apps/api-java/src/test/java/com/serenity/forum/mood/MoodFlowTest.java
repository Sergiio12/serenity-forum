package com.serenity.forum.mood;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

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

    @Autowired
    private JdbcTemplate jdbc;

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

    @Test
    void theMemberUnwritesTodayAndEmptiesTheJournalWithItsHistory() throws Exception {
        String memberName = registerNamed("moodclear");
        String member = login(memberName, "Serenidad123");
        Long userId = userRepository.findByUsername(memberName).orElseThrow().getId();

        putAs("/api/mood/today", member, "{\"mood\":2,\"note\":\"Algo que no quiero conservar.\"}")
                .andExpect(status().isOk());
        putAs("/api/mood/today", member, "{\"mood\":3,\"note\":\"Reescrito.\"}").andExpect(status().isOk());
        moodRepository.save(new MoodEntry(userRepository.findByUsername(memberName).orElseThrow(),
                LocalDate.now().minusDays(1), 4, "Ayer."));

        // The revision rows know who and when, never what was written (S-98).
        assertThat(jdbc.queryForObject("select count(*) from mood_entries_aud where user_id = ?", Integer.class,
                userId)).isPositive();
        assertThat(jdbc.queryForList("select note from mood_entries_aud where user_id = ?", String.class, userId))
                .containsOnlyNulls();

        // Today can be unwritten; yesterday stays.
        var afterToday = jsonOf(deleteAs("/api/mood/today", member).andExpect(status().isOk()));
        assertThat(afterToday.path("today").isNull()).isTrue();
        assertThat(afterToday.path("recent").size()).isEqualTo(1);
        deleteAs("/api/mood/today", member).andExpect(status().isOk()); // idempotent

        // The whole journal goes with its history, and the audit trail does not mention it.
        deleteAs("/api/mood", member).andExpect(status().isNoContent());
        var empty = jsonOf(getAs("/api/mood/me", member));
        assertThat(empty.path("recent").size()).isZero();
        assertThat(empty.path("longest").asInt()).isZero();
        assertThat(jdbc.queryForObject("select count(*) from mood_entries_aud where user_id = ?", Integer.class,
                userId)).isZero();
        assertThat(auditTrail.findAll()).noneMatch(entry -> entry.getAction().toLowerCase().contains("mood")
                || String.valueOf(entry.getDetail()).toLowerCase().contains("diario")
                || String.valueOf(entry.getDetail()).contains("mood_entries"));

        deleteAs("/api/mood", null).andExpect(status().isUnauthorized());
    }
}
