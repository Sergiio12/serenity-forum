package com.serenity.forum.auth;

import com.serenity.forum.common.BadRequestException;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * The password rule of the forum, enforced on registration and on every change
 * of password: at least ten characters mixing upper case, lower case and
 * digits, and no stretch of the member's own identity inside. One single source of
 * truth shared by every entry point —and mirrored, with the same words, by
 * {@code core/password-policy.ts} on the interface, so nobody discovers the
 * rule by being rejected.
 */
public final class PasswordPolicy {

    /** Human readable explanation shown whenever a password is too weak. */
    public static final String RULE =
            "La contraseña debe tener al menos 10 caracteres, con mayúsculas, minúsculas y números.";

    /** Explanation shown when the password carries the member's own identity. */
    public static final String CARRIES_IDENTITY =
            "La contraseña no puede llevar tu nombre de usuario ni tu correo electrónico, ni en parte.";

    private static final Pattern STRONG = Pattern.compile("^(?=.*[A-Z])(?=.*[a-z])(?=.*\\d).{10,72}$");

    /** Everything that is not a letter or a digit, for comparing names. */
    private static final Pattern NOT_A_WORD_CHARACTER = Pattern.compile("[^\\p{IsAlphabetic}\\p{IsDigit}]");

    /**
     * A run of characters this long, shared with the account's own name, is the
     * password carrying that name: five letters of a name nobody but its owner
     * would put there, with or without the digit that follows. Shorter runs turn
     * up inside ordinary words by chance —a member called "ana" would be refused
     * "Banana2026"— and say nothing.
     */
    private static final int MINIMUM_SIGNAL = 5;

    private PasswordPolicy() {
        // Static policy.
    }

    /**
     * Whether the candidate satisfies the shape of the rule, on its own.
     */
    public static boolean valid(String password) {
        return password != null && STRONG.matcher(password).matches();
    }

    /**
     * The reason a candidate is rejected, or nothing when the password holds.
     * The identity of the account is part of the rule: the first thing anybody
     * tries against a stolen account is its own name, so a password carrying it
     * is the one that turns a guess into a session.
     */
    public static Optional<String> problem(String password, String username, String email) {
        if (!valid(password)) {
            return Optional.of(RULE);
        }
        return carriesIdentity(password, username, email) ? Optional.of(CARRIES_IDENTITY) : Optional.empty();
    }

    /**
     * Refuses a candidate that {@link #problem} would reject, as the 400 the
     * registration and the password change answer. Each text is thrown where
     * it is declared so the dictionary check can see it.
     */
    public static void require(String password, String username, String email) {
        if (!valid(password)) {
            throw new BadRequestException(RULE);
        }
        if (carriesIdentity(password, username, email)) {
            throw new BadRequestException(CARRIES_IDENTITY);
        }
    }

    private static boolean carriesIdentity(String password, String username, String email) {
        String candidate = words(password);
        return shares(candidate, username) || shares(candidate, email) || shares(candidate, localPart(email));
    }

    /** The part of an address before the {@code @}, which is the part people reuse. */
    private static String localPart(String email) {
        if (email == null) {
            return null;
        }
        int at = email.indexOf('@');
        return at > 0 ? email.substring(0, at) : null;
    }

    /**
     * Compared as a name and not as its exact text: "nube_tinta" and "NubeTinta"
     * are the same name written twice, and the trailing digit of "ana_cardenal_1"
     * does not keep "Anacardenal2026" from being that name with a year appended.
     * What matters is the longest stretch the password and the piece of identity
     * hold in common, in either direction: the name whole inside the password, or
     * the password built out of the pieces of the name.
     */
    private static boolean shares(String password, String piece) {
        if (piece == null) {
            return false;
        }
        return longestCommonRun(password, words(piece)) >= MINIMUM_SIGNAL;
    }

    /** How long the stretch both hold in common is, counted in linear space. */
    private static int longestCommonRun(String a, String b) {
        if (a.isEmpty() || b.isEmpty()) {
            return 0;
        }
        int[] above = new int[b.length() + 1];
        int longest = 0;
        for (int i = 1; i <= a.length(); i++) {
            int[] row = new int[b.length() + 1];
            for (int j = 1; j <= b.length(); j++) {
                if (a.charAt(i - 1) == b.charAt(j - 1)) {
                    row[j] = above[j - 1] + 1;
                    longest = Math.max(longest, row[j]);
                }
            }
            above = row;
        }
        return longest;
    }

    /** Lower case letters and digits only. */
    private static String words(String value) {
        return NOT_A_WORD_CHARACTER.matcher(value.trim().toLowerCase(Locale.ROOT)).replaceAll("");
    }
}
