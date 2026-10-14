package com.serenity.forum.notification;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.serenity.forum.common.i18n.Interpolation;
import com.serenity.forum.common.i18n.MessageKey;

import java.util.ArrayList;
import java.util.List;

/**
 * What a notification says, kept as a Spanish template plus its arguments so
 * the text can be rendered in the reader's language when it is read, not in
 * the writer's when it is stored. The template is the dictionary key (the same
 * convention as {@code ApiException} and {@code MessageKey}); the arguments are
 * free text (a username, a thread title, an excerpt) rendered as they are, or
 * a {@link MessageKey} for a translatable noun («permanente», «Me gusta»).
 *
 * @param template the Spanish text with {@code {0}}, {@code {1}}… placeholders
 * @param args     one value per placeholder, {@code String} or {@link MessageKey}
 */
public record Notice(String template, List<Object> args) {

    /** Field of the JSON object an argument becomes when it is a {@link MessageKey}. */
    static final String KEY_FIELD = "key";

    /** Builds a notice from a Spanish template and its arguments. */
    public static Notice of(String template, Object... args) {
        List<Object> values = new ArrayList<>(args.length);
        for (Object arg : args) {
            values.add(arg instanceof MessageKey key ? key : String.valueOf(arg));
        }
        return new Notice(template, List.copyOf(values));
    }

    /** The Spanish rendering, as it was stored before templates existed. */
    public String text() {
        return Interpolation.fill(template, args.toArray());
    }

    /**
     * The arguments as a JSON array for the {@code notifications.args} column:
     * free text as a string, a translatable noun as {@code {"key": "…"}}.
     */
    public String argsJson(ObjectMapper mapper) {
        ArrayNode array = mapper.createArrayNode();
        for (Object arg : args) {
            if (arg instanceof MessageKey key) {
                array.addObject().put(KEY_FIELD, key.text());
            } else {
                array.add(String.valueOf(arg));
            }
        }
        try {
            return mapper.writeValueAsString(array);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("No se pudieron serializar los argumentos de la notificación", e);
        }
    }

    /**
     * The inverse of {@link #argsJson(ObjectMapper)}; anything unreadable
     * yields no arguments, and the caller falls back to the stored Spanish.
     */
    public static Object[] parseArgs(ObjectMapper mapper, String json) {
        if (json == null || json.isBlank()) {
            return new Object[0];
        }
        try {
            JsonNode node = mapper.readTree(json);
            if (!node.isArray()) {
                return null;
            }
            List<Object> values = new ArrayList<>(node.size());
            for (JsonNode item : node) {
                if (item instanceof ObjectNode object && object.hasNonNull(KEY_FIELD)) {
                    values.add(MessageKey.of(object.get(KEY_FIELD).asText()));
                } else {
                    values.add(item.asText());
                }
            }
            return values.toArray();
        } catch (JsonProcessingException e) {
            return null;
        }
    }
}
