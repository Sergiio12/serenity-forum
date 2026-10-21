package com.serenity.forum.user;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.Period;
import java.time.temporal.ChronoUnit;
import java.time.format.DateTimeParseException;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

import com.serenity.forum.common.BadRequestException;

/**
 * Birthday use cases: parsing birth dates and listing the members whose
 * birthday is today or falls inside the coming days.
 */
@Service
public class BirthdayService {

    /**
     * How far ahead the birthday widget looks, in days.
     */
    static final int DEFAULT_WINDOW_DAYS = 7;

    private final UserRepository users;
    private final UserMapper userMapper;

    public BirthdayService(UserRepository users, UserMapper userMapper) {
        this.users = users;
        this.userMapper = userMapper;
    }

    /**
     * The members whose birthday is today or falls inside the next
     * {@code windowDays} days, today first and then by proximity.
     */
    @Transactional(readOnly = true)
    public List<BirthdayDto> upcoming(int windowDays) {
        LocalDate today = LocalDate.now();
        List<ForumUser> celebrating = users.findWithVisibleBirthDate().stream()
                .filter(user -> ChronoUnit.DAYS.between(today, nextOccurrence(user.getBirthDate(), today))
                        <= windowDays)
                .toList();
        // The cards of the window in one read of their settings (B-59: it was
        // one read per member with a birth date, inside the window or not).
        Map<Long, MemberCardDto> cards = userMapper.toCards(celebrating);
        return celebrating.stream()
                .map(user -> entryOf(user, cards.get(user.getId()), today))
                .sorted(Comparator.comparingLong(BirthdayDto::daysUntilBirthday)
                        .thenComparing(entry -> entry.card().username(), String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    /**
     * Whether the given birth date is celebrated today, honouring the
     * 29th of February on non-leap years.
     */
    public static boolean isBirthday(LocalDate birthDate) {
        return birthDate != null && nextOccurrence(birthDate, LocalDate.now()).equals(LocalDate.now());
    }

    /**
     * Parses an optional ISO-8601 birth date, rejecting future dates and
     * dates older than 1900. Static because it is a pure validation rule
     * also applied by the profile use cases.
     */
    public static LocalDate parseBirthDate(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        LocalDate parsed;
        try {
            parsed = LocalDate.parse(raw.trim());
        } catch (DateTimeParseException exception) {
            throw new BadRequestException("La fecha de nacimiento debe tener el formato yyyy-MM-dd.");
        }
        LocalDate today = LocalDate.now();
        if (parsed.isAfter(today)) {
            throw new BadRequestException("La fecha de nacimiento no puede estar en el futuro.");
        }
        if (parsed.isBefore(LocalDate.of(1900, 1, 1))) {
            throw new BadRequestException("La fecha de nacimiento no puede ser anterior a 1900.");
        }
        if (!AgePolicy.isAllowed(parsed, today)) {
            throw new BadRequestException(AgePolicy.UNDERAGE_MESSAGE);
        }
        return parsed;
    }

    private static BirthdayDto entryOf(ForumUser user, MemberCardDto card, LocalDate today) {
        LocalDate birth = user.getBirthDate();
        LocalDate next = nextOccurrence(birth, today);
        return new BirthdayDto(card, monthDayOf(birth), next.equals(today),
                ChronoUnit.DAYS.between(today, next), Period.between(birth, next).getYears());
    }

    /** The ISO 8601 month-day ({@code --MM-DD}) of a date, or null: what a profile may show. */
    public static String monthDayOf(LocalDate date) {
        return date == null ? null : java.time.MonthDay.from(date).toString();
    }

    /**
     * The next occurrence of a birth month-day on or after the given day,
     * clamping the 29th of February to the 28th on non-leap years.
     */
    static LocalDate nextOccurrence(LocalDate birth, LocalDate today) {
        LocalDate candidate = safeDate(today.getYear(), birth);
        if (candidate.isBefore(today)) {
            candidate = safeDate(today.getYear() + 1, birth);
        }
        return candidate;
    }

    private static LocalDate safeDate(int year, LocalDate birth) {
        try {
            return LocalDate.of(year, birth.getMonth(), birth.getDayOfMonth());
        } catch (java.time.DateTimeException leapYear) {
            return LocalDate.of(year, 2, 28);
        }
    }
}
