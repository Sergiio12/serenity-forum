package com.serenity.forum.user;

/**
 * A member with an upcoming birthday: who they are, when it is and how old
 * they will turn. {@code birthday} is the ISO month-day ({@code --MM-DD}):
 * the year, and with it the full date of birth, stays on the server (S-06).
 */
public record BirthdayDto(MemberCardDto card, String birthday, boolean birthdayToday,
        long daysUntilBirthday, int turningAge) {
}
