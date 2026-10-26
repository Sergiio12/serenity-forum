package com.serenity.forum.mood;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.mood.MoodDtos.MoodDayDto;
import com.serenity.forum.mood.MoodDtos.MoodSummaryDto;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;

/**
 * The members' private mood journal: one check-in per day, current streak
 * and personal history. Nothing here is ever exposed to other members.
 */
@Service
public class MoodService {

    private static final int RECENT_DAYS = 30;
    private static final ZoneId ZONE = ZoneId.systemDefault();

    private final MoodEntryRepository moodRepository;
    private final UserRepository userRepository;

    @PersistenceContext
    private EntityManager entityManager;

    public MoodService(MoodEntryRepository moodRepository, UserRepository userRepository) {
        this.moodRepository = moodRepository;
        this.userRepository = userRepository;
    }

    /**
     * Overview of the caller's journal: today's entry when already logged,
     * current streak, longest streak and the last 30 days.
     */
    @Transactional(readOnly = true)
    public MoodSummaryDto summary(String username) {
        ForumUser user = requireUser(username);
        LocalDate today = LocalDate.now(ZONE);
        MoodEntry todayEntry = moodRepository.findByUserIdAndEntryDate(user.getId(), today).orElse(null);
        List<MoodDayDto> recent = moodRepository
                .findRecent(user.getId(), today.minusDays(RECENT_DAYS - 1), PageRequest.of(0, RECENT_DAYS))
                .stream()
                .map(MoodService::toDay)
                .toList();
        List<LocalDate> dates = moodRepository.findDatesByUserId(user.getId());
        return new MoodSummaryDto(todayEntry == null ? null : toDay(todayEntry),
                currentStreak(dates, today), longestStreak(dates), recent);
    }

    /**
     * Creates or replaces today's check-in and returns the fresh overview.
     */
    @Transactional
    public MoodSummaryDto saveToday(String username, int mood, String note) {
        if (mood < 1 || mood > 5) {
            throw new BadRequestException("El ánimo se valora del 1 al 5.");
        }
        ForumUser user = requireUser(username);
        String cleanNote = normalizeNote(note);
        LocalDate today = LocalDate.now(ZONE);
        MoodEntry entry = moodRepository.findByUserIdAndEntryDate(user.getId(), today)
                .orElseGet(() -> new MoodEntry(user, today, mood, cleanNote));
        entry.setMood(mood);
        entry.setNote(cleanNote);
        moodRepository.save(entry);
        return summary(username);
    }

    /**
     * Removes today's check-in, if any, and returns the fresh overview. The
     * journal belongs to the member: what was written today can be unwritten
     * today (S-99).
     */
    @Transactional
    public MoodSummaryDto deleteToday(String username) {
        ForumUser user = requireUser(username);
        moodRepository.findByUserIdAndEntryDate(user.getId(), LocalDate.now(ZONE)).ifPresent(moodRepository::delete);
        return summary(username);
    }

    /**
     * Erases the whole journal of the member, revision rows included (S-99):
     * the same native path the account erasure takes, so that no copy of a
     * note survives the member's decision. Nothing is written to the audit
     * trail on purpose: that a member emptied their journal is itself
     * sensitive, and the staff has no business knowing.
     */
    @Transactional
    public void clearJournal(String username) {
        ForumUser user = requireUser(username);
        entityManager.flush();
        entityManager.createNativeQuery("delete from mood_entries_aud where user_id = ?1")
                .setParameter(1, user.getId()).executeUpdate();
        entityManager.createNativeQuery("delete from mood_entries where user_id = ?1")
                .setParameter(1, user.getId()).executeUpdate();
        entityManager.clear();
    }

    /**
     * Streak of consecutive days ending today (or yesterday when today is
     * still unlogged: the streak stays alive until the day is over).
     */
    private int currentStreak(List<LocalDate> dates, LocalDate today) {
        Set<LocalDate> set = new HashSet<>(dates);
        LocalDate cursor = set.contains(today) ? today : today.minusDays(1);
        int streak = 0;
        while (set.contains(cursor)) {
            streak++;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }

    private int longestStreak(List<LocalDate> dates) {
        if (dates.isEmpty()) {
            return 0;
        }
        List<LocalDate> sorted = new ArrayList<>(new HashSet<>(dates));
        sorted.sort(Collections.reverseOrder());
        int best = 1;
        int run = 1;
        for (int i = 1; i < sorted.size(); i++) {
            if (sorted.get(i - 1).minusDays(1).equals(sorted.get(i))) {
                run++;
            } else {
                run = 1;
            }
            best = Math.max(best, run);
        }
        return best;
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new BadRequestException("Miembro no encontrado."));
    }

    private static MoodDayDto toDay(MoodEntry entry) {
        return new MoodDayDto(entry.getEntryDate().toString(), entry.getMood(), entry.getNote());
    }

    private String normalizeNote(String note) {
        if (note == null) {
            return null;
        }
        String trimmed = note.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
