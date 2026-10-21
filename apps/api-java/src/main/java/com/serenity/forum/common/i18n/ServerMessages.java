package com.serenity.forum.common.i18n;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.HttpServletRequest;

/**
 * The language of what the server says to a person (ADR 0027): the detail of a
 * problem response, a validation message. Same contract as the SPA's
 * {@code I18nService}: the Spanish source text is the key, the English
 * dictionary ({@code classpath:i18n/en.json}) maps it, and a text without entry
 * degrades to Spanish instead of to a key. {@code tools/i18n-map server-check}
 * keeps the dictionary complete against the Java sources.
 *
 * <p>Templates use positional placeholders ({@code {0}}) filled after the
 * lookup, so «Ya sigues a {0}.» translates whoever {0} is; an argument wrapped
 * in {@link MessageKey} is a translatable noun and goes through the dictionary
 * as well, a plain argument never does (a username that happens to read
 * «Usuario» must stay «Usuario»).
 *
 * <p>The locale comes from {@code Accept-Language} through Spring's
 * {@code LocaleContextHolder} (see {@code I18nConfig}); Spanish answers
 * everything else.
 */
@Component
public class ServerMessages {

    /** Languages the server speaks besides Spanish, each with a dictionary on the classpath. */
    public static final String[] TRANSLATED = { "en" };

    static final String DICTIONARY_PATH = "i18n/%s.json";

    private final Map<String, Map<String, String>> dictionaries;

    public ServerMessages(ObjectMapper mapper) {
        this.dictionaries = new HashMap<>();
        for (String lang : TRANSLATED) {
            dictionaries.put(lang, load(mapper, lang));
        }
    }

    /** The message in the language of the current request. */
    public String translate(String template, Object... args) {
        return translate(template, LocaleContextHolder.getLocale(), args);
    }

    /** The message in the given locale: English when there is an entry, the Spanish source otherwise. */
    public String translate(String template, Locale locale, Object... args) {
        Map<String, String> dictionary = dictionaryFor(locale);
        String text = dictionary.getOrDefault(template, template);
        return Interpolation.fill(text, arg -> render(arg, dictionary), args);
    }

    /**
     * The locale a request asks for, for the filters that answer before the
     * {@code DispatcherServlet} has resolved one: the first entry of
     * {@code Accept-Language} the server speaks, Spanish without header or
     * match. Not {@code request.getLocale()} alone, which falls back to the
     * JVM's default locale —whatever the host happens to run with.
     */
    public Locale localeOf(HttpServletRequest request) {
        if (request.getHeader(HttpHeaders.ACCEPT_LANGUAGE) == null) {
            return I18nConfig.DEFAULT_LOCALE;
        }
        for (Locale candidate : Collections.list(request.getLocales())) {
            if (I18nConfig.DEFAULT_LOCALE.getLanguage().equals(candidate.getLanguage())) {
                return I18nConfig.DEFAULT_LOCALE;
            }
            if (speaks(candidate)) {
                return candidate;
            }
        }
        return I18nConfig.DEFAULT_LOCALE;
    }

    /** Whether the locale has a dictionary of its own (Spanish needs none). */
    public boolean speaks(Locale locale) {
        return locale != null && dictionaries.containsKey(locale.getLanguage());
    }

    private Map<String, String> dictionaryFor(Locale locale) {
        if (locale == null) {
            return Map.of();
        }
        return dictionaries.getOrDefault(locale.getLanguage(), Map.of());
    }

    private static String render(Object arg, Map<String, String> dictionary) {
        if (arg == null) {
            return "";
        }
        if (arg instanceof MessageKey key) {
            return dictionary.getOrDefault(key.text(), key.text());
        }
        return String.valueOf(arg);
    }

    private static Map<String, String> load(ObjectMapper mapper, String lang) {
        ClassPathResource resource = new ClassPathResource(String.format(DICTIONARY_PATH, lang));
        try (InputStream in = resource.getInputStream()) {
            return Map.copyOf(mapper.readValue(in, new TypeReference<Map<String, String>>() { }));
        } catch (IOException ex) {
            // A missing or malformed dictionary is a packaging error, not a runtime condition to hide.
            throw new UncheckedIOException("No se pudo leer el diccionario " + resource.getPath(), ex);
        }
    }
}
