package com.serenity.forum.common.i18n;

/**
 * A translatable text that travels as a value instead of being rendered on
 * the spot: the noun of «{0} no encontrado: {1}» (never the free text a person
 * typed), the heading of a block of the email digest, the note of one of its
 * lines. Wrapping it tells {@link ServerMessages} —and the dictionary check in
 * {@code tools/i18n-map}— that this is a key; a plain {@code String} argument
 * is always rendered as it is.
 *
 * @param text the Spanish source text, which doubles as the dictionary key
 */
public record MessageKey(String text) {

    /** Marks a Spanish text as a key to translate when the message is rendered. */
    public static MessageKey of(String text) {
        return new MessageKey(text);
    }

    @Override
    public String toString() {
        return text;
    }
}
