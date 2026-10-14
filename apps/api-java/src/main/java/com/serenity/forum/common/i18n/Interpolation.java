package com.serenity.forum.common.i18n;

import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Fills the positional placeholders of a message template: {@code "Ya sigues a
 * {0}."} with {@code ["ana"]} is «Ya sigues a ana.». Deliberately not
 * {@link java.text.MessageFormat}: that one swallows apostrophes, formats
 * numbers with grouping («1.234») and throws on braces in the arguments, and a
 * username is free text that must reach the screen untouched. A placeholder
 * without argument stays as written, so a mismatch is visible instead of
 * silent.
 */
public final class Interpolation {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\d+)}");

    private Interpolation() {
        // Utility class: no instances.
    }

    /** Fills {@code {n}} with {@code render.apply(args[n])}; {@code null} renders empty. */
    public static String fill(String template, Function<Object, String> render, Object... args) {
        if (args == null || args.length == 0 || template.indexOf('{') < 0) {
            return template;
        }
        Matcher matcher = PLACEHOLDER.matcher(template);
        StringBuilder out = new StringBuilder(template.length() + 16);
        while (matcher.find()) {
            int index = Integer.parseInt(matcher.group(1));
            String value = index < args.length ? render.apply(args[index]) : matcher.group();
            matcher.appendReplacement(out, Matcher.quoteReplacement(value));
        }
        matcher.appendTail(out);
        return out.toString();
    }

    /** Fills the template with the arguments as they are (Spanish, no dictionary). */
    public static String fill(String template, Object... args) {
        return fill(template, arg -> arg == null ? "" : String.valueOf(arg), args);
    }
}
