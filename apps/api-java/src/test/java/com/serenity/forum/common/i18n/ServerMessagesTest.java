package com.serenity.forum.common.i18n;

import java.util.Locale;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.mock.web.MockHttpServletRequest;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.NotFoundException;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The server's dictionary, without a context: the lookup, the placeholders and
 * what is translated and what is not.
 */
class ServerMessagesTest {

    private final ServerMessages messages = new ServerMessages(new ObjectMapper());

    @Test
    @DisplayName("Spanish is the source: the template comes back as written, filled in")
    void spanishIsTheSource() {
        assertThat(messages.translate("Ya sigues a {0}.", Locale.forLanguageTag("es"), "ana"))
                .isEqualTo("Ya sigues a ana.");
        assertThat(messages.translate("Ya sigues a {0}.", Locale.forLanguageTag("fr"), "ana"))
                .as("un idioma sin diccionario responde en español")
                .isEqualTo("Ya sigues a ana.");
        assertThat(messages.translate("Ya sigues a {0}.", (Locale) null, "ana")).isEqualTo("Ya sigues a ana.");
    }

    @Test
    @DisplayName("English comes from the dictionary and the arguments are filled after the lookup")
    void englishComesFromTheDictionary() {
        assertThat(messages.translate("Ya sigues a {0}.", Locale.ENGLISH, "ana")).isEqualTo("You already follow ana.");
        assertThat(messages.translate("Ya sigues a {0}.", Locale.US, "ana"))
                .as("en-US usa el diccionario inglés")
                .isEqualTo("You already follow ana.");
        assertThat(messages.translate("Estás en silencio hasta el {0}. Motivo: {1}", Locale.ENGLISH, "lunes", "spam"))
                .isEqualTo("You are muted until lunes. Reason: spam");
    }

    @Test
    @DisplayName("a text without entry degrades to Spanish, never to a key or an error")
    void missingEntryDegradesToSpanish() {
        assertThat(messages.translate("Texto sin traducción {0}", Locale.ENGLISH, 3))
                .isEqualTo("Texto sin traducción 3");
    }

    @Test
    @DisplayName("a MessageKey argument is translated too; a plain String never is")
    void messageKeyArgumentsAreTranslated() {
        assertThat(messages.translate("{0} no encontrado: {1}", Locale.ENGLISH, MessageKey.of("Usuario"), 7))
                .isEqualTo("User not found: 7");
        assertThat(messages.translate("Ya sigues a {0}.", Locale.ENGLISH, "Usuario"))
                .as("un nombre de usuario que coincide con una clave se respeta tal cual")
                .isEqualTo("You already follow Usuario.");
    }

    @Test
    @DisplayName("the arguments reach the text untouched: braces, quotes and numbers included")
    void argumentsAreNotInterpreted() {
        assertThat(Interpolation.fill("Hola {0}", "{1} 'x' $\\ 1234"))
                .isEqualTo("Hola {1} 'x' $\\ 1234");
        assertThat(Interpolation.fill("El avatar no puede superar {0} bytes.", 1_048_576))
                .as("sin separador de miles, a diferencia de MessageFormat")
                .isEqualTo("El avatar no puede superar 1048576 bytes.");
        assertThat(Interpolation.fill("Sin marcadores", "sobra")).isEqualTo("Sin marcadores");
        assertThat(Interpolation.fill("Falta {1}", "solo uno"))
                .as("un marcador sin valor se ve").isEqualTo("Falta {1}");
        assertThat(Interpolation.fill("Nulo: {0}", (Object) null)).isEqualTo("Nulo: ");
    }

    @Test
    @DisplayName("an ApiException keeps the Spanish message and exposes template and arguments")
    void apiExceptionKeepsTemplateAndArguments() {
        NotFoundException ex = new NotFoundException("Etiqueta", "calma");
        assertThat(ex.getMessage()).isEqualTo("Etiqueta no encontrada: calma");
        assertThat(ex.getTemplate()).isEqualTo("{0} no encontrada: {1}");
        assertThat(ex.getArgs()).containsExactly(MessageKey.of("Etiqueta"), "calma");
        assertThat(messages.translate(ex.getTemplate(), Locale.ENGLISH, ex.getArgs()))
                .isEqualTo("Tag not found: calma");

        NotFoundException dynamic = NotFoundException.of("No sigues a {0}", "ana");
        assertThat(dynamic.getMessage()).isEqualTo("No sigues a ana");
        assertThat(dynamic.getTemplate()).isEqualTo("No sigues a {0}");
    }

    @Test
    @DisplayName("without a request the current locale is whatever the context holds, Spanish by default")
    void currentLocaleFollowsTheContext() {
        LocaleContextHolder.resetLocaleContext();
        try {
            LocaleContextHolder.setLocale(Locale.ENGLISH);
            assertThat(messages.translate("Foro privado")).isEqualTo("Private forum");
        } finally {
            LocaleContextHolder.resetLocaleContext();
        }
    }

    @Test
    @DisplayName("a filter reads the language from Accept-Language, never from the JVM default")
    void localeOfRequestReadsTheHeader() {
        // MockHttpServletRequest prefers English when nothing says otherwise, as a
        // Tomcat on an English host would: without the header that must not count.
        MockHttpServletRequest noHeader = new MockHttpServletRequest();
        assertThat(noHeader.getLocale()).isEqualTo(Locale.ENGLISH);
        assertThat(messages.localeOf(noHeader))
                .as("sin cabecera la petición responde en español aunque la JVM prefiera otro idioma")
                .isEqualTo(I18nConfig.DEFAULT_LOCALE);

        MockHttpServletRequest english = new MockHttpServletRequest();
        english.setPreferredLocales(java.util.List.of(Locale.UK, Locale.ENGLISH));
        assertThat(messages.localeOf(english).getLanguage()).isEqualTo("en");

        MockHttpServletRequest unknownFirst = new MockHttpServletRequest();
        unknownFirst.setPreferredLocales(java.util.List.of(Locale.FRENCH, Locale.ENGLISH));
        assertThat(messages.localeOf(unknownFirst).getLanguage()).as("el primero que habla").isEqualTo("en");

        MockHttpServletRequest spanishFirst = new MockHttpServletRequest();
        spanishFirst.setPreferredLocales(java.util.List.of(Locale.forLanguageTag("es-ES"), Locale.ENGLISH));
        assertThat(messages.localeOf(spanishFirst)).isEqualTo(I18nConfig.DEFAULT_LOCALE);
    }
}
