package com.serenity.forum.mood;

import java.util.List;

/**
 * Public shapes of the mood journal.
 */
public final class MoodDtos {

    /** One day of the journal. */
    public record MoodDayDto(String date, int mood, String note) {
    }

    /**
     * Journal overview for the widget: today's entry (when already logged),
     * the current streak of consecutive days and the best one ever.
     */
    public record MoodSummaryDto(MoodDayDto today, int streak, int longest, List<MoodDayDto> recent) {
    }

    private MoodDtos() {
    }
}
