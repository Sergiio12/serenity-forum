package com.serenity.forum.user;

import java.time.LocalDate;

/**
 * A member with an upcoming birthday: who they are, when it is and how old
 * they will turn.
 */
public record BirthdayDto(MemberCardDto card, LocalDate birthDate, boolean birthdayToday,
        long daysUntilBirthday, int turningAge) {
}
