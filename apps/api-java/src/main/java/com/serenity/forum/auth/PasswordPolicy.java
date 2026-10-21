package com.serenity.forum.auth;

import com.serenity.forum.common.BadRequestException;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * The password rule of the forum, enforced on registration and on every change
 * of password: at least ten characters mixing upper case, lower case and
 * digits, no stretch of the member's own identity inside, and not one of the
 * passwords everybody tries first. One single source of truth shared by every
 * entry point —and mirrored, with the same words, by
 * {@code core/password-policy.ts} on the interface, so nobody discovers the
 * rule by being rejected.
 *
 * <p>The list of common passwords ({@code passwords/common.txt}) is the union
 * of two public top-10 000 lists (SecLists, MIT), lower case, five characters
 * or more. A candidate is refused when, in lower case, it is one of them, or
 * when it is one of them with digits or symbols appended or prepended:
 * {@code Password2026!} is {@code password} to anybody guessing, and the shape
 * rule alone would have let it through.</p>
 */
public final class PasswordPolicy {

    /** Human readable explanation shown whenever a password is too weak. */
    public static final String RULE =
            "La contraseña debe tener al menos 10 caracteres, con mayúsculas, minúsculas y números.";

    /** Explanation shown when the password carries the member's own identity. */
    public static final String CARRIES_IDENTITY =
            "La contraseña no puede llevar tu nombre de usuario ni tu correo electrónico, ni en parte.";

    /** Explanation shown when the password is one everybody tries first. */
    public static final String TOO_COMMON =
            "Esa contraseña está entre las más usadas del mundo: elige una que no aparezca en listas filtradas.";

    /** Advice code: the password is on the list of common passwords. */
    public static final String ADVICE_COMMON = "common";

    /** Advice code: the password carries the member's user name or e-mail. */
    public static final String ADVICE_IDENTITY = "identity";

    private static final Pattern STRONG = Pattern.compile("^(?=.*[A-Z])(?=.*[a-z])(?=.*\\d).{10,72}$");

    /** Digits and symbols people append or prepend to a word they know is weak. */
    private static final Pattern DECORATION = Pattern.compile("^[^\\p{IsAlphabetic}]+|[^\\p{IsAlphabetic}]+$");

    private static final String COMMON_LIST = "/passwords/common.txt";

    private static final Set<String> COMMON = loadCommon();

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
        if (carriesIdentity(password, username, email)) {
            return Optional.of(CARRIES_IDENTITY);
        }
        return common(password) ? Optional.of(TOO_COMMON) : Optional.empty();
    }

    /**
     * What a sign-in should gently point out about a password that is already
     * in use: {@link #ADVICE_COMMON}, {@link #ADVICE_IDENTITY} or {@code null}
     * when there is nothing to say. Form (length, character classes) is not
     * reported: an old password that worked keeps working, and that rule is
     * the one least worth an interruption.
     */
    public static String advice(String password, String username, String email) {
        if (common(password)) {
            return ADVICE_COMMON;
        }
        return carriesIdentity(password, username, email) ? ADVICE_IDENTITY : null;
    }

    /**
     * Whether the candidate, or the word left once its decoration of digits
     * and symbols is removed, is in the list of common passwords.
     */
    public static boolean common(String password) {
        String lower = password.trim().toLowerCase(Locale.ROOT);
        if (COMMON.contains(lower)) {
            return true;
        }
        String stem = DECORATION.matcher(lower).replaceAll("");
        return !stem.equals(lower) && COMMON.contains(stem);
    }

    /** How many entries the list holds, for the start-up log and the tests. */
    public static int commonListSize() {
        return COMMON.size();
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
        if (common(password)) {
            throw new BadRequestException(TOO_COMMON);
        }
    }

    private static Set<String> loadCommon() {
        InputStream stream = PasswordPolicy.class.getResourceAsStream(COMMON_LIST);
        if (stream == null) {
            throw new IllegalStateException("Falta la lista de contraseñas comunes " + COMMON_LIST + ".");
        }
        Set<String> entries = new HashSet<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (!line.isBlank()) {
                    entries.add(line.trim().toLowerCase(Locale.ROOT));
                }
            }
        } catch (IOException failure) {
            throw new UncheckedIOException("No se pudo leer " + COMMON_LIST + ".", failure);
        }
        return Set.copyOf(entries);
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
