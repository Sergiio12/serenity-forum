package com.serenity.forum.user;

import java.time.LocalDate;

/**
 * Minimum age of the community (ADR 0019). Registration asks for an explicit
 * declaration and the profile refuses birth dates below it; both read the same
 * number so the rule can change in exactly one place.
 */
public final class AgePolicy {

    /** Years a person must have to join. */
    public static final int MINIMUM_AGE = 16;

    /** Validation message of the registration declaration. */
    public static final String DECLARATION_MESSAGE =
            "debes confirmar que tienes " + MINIMUM_AGE + " años o más";

    /** Message returned when a birth date says the person is younger. */
    public static final String UNDERAGE_MESSAGE = "Serenity es una comunidad para personas de " + MINIMUM_AGE
            + " años o más, así que no podemos guardar esa fecha de nacimiento. Si tienes menos de " + MINIMUM_AGE
            + ", en la página de ayuda hay líneas pensadas para ti.";

    private AgePolicy() {
    }

    /**
     * Whether a birth date is compatible with the minimum age on a given day.
     * A missing date is allowed: the profile field is optional.
     */
    public static boolean isAllowed(LocalDate birthDate, LocalDate today) {
        return birthDate == null || !birthDate.plusYears(MINIMUM_AGE).isAfter(today);
    }

    /** Latest birth date a member may declare today. */
    public static LocalDate latestAllowedBirthDate(LocalDate today) {
        return today.minusYears(MINIMUM_AGE);
    }
}
