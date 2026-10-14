package com.serenity.forum.common.i18n;

/**
 * An argument of a message that is itself a translatable text: the noun of
 * «{0} no encontrado: {1}», never the free text a person typed. Wrapping it
 * tells {@link ServerMessages} to look it up in the dictionary; a plain
 * {@code String} argument is always rendered as it is.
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
