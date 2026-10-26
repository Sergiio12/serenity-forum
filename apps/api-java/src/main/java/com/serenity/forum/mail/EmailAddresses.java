package com.serenity.forum.mail;

/** Small helpers for addresses that reach a screen, a mail body or the trail. */
public final class EmailAddresses {

    private EmailAddresses() {
    }

    /** {@code nube_tinta@example.org} → {@code n***@example.org}; the owner knows the rest. */
    public static String mask(String email) {
        if (email == null) {
            return null;
        }
        int at = email.indexOf('@');
        if (at <= 0) {
            return "***";
        }
        return email.charAt(0) + "***" + email.substring(at);
    }
}
