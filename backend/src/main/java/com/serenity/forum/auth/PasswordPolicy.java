package com.serenity.forum.auth;

import java.util.regex.Pattern;

/**
 * The password rule of the forum, enforced on registration and on every
 * change of password: at least ten characters mixing upper case, lower case
 * and digits. One single source of truth shared by every entry point.
 */
public final class PasswordPolicy {

    /** Human readable explanation shown whenever a password is rejected. */
    public static final String RULE =
            "La contraseña debe tener al menos 10 caracteres, con mayúsculas, minúsculas y números.";

    private static final Pattern STRONG = Pattern.compile("^(?=.*[A-Z])(?=.*[a-z])(?=.*\\d).{10,72}$");

    private PasswordPolicy() {
        // Static policy.
    }

    /**
     * Whether the candidate password satisfies the rule.
     */
    public static boolean valid(String password) {
        return password != null && STRONG.matcher(password).matches();
    }
}
