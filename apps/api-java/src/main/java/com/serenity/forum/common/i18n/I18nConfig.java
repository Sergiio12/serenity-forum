package com.serenity.forum.common.i18n;

import java.util.List;
import java.util.Locale;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.LocaleResolver;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

/**
 * Which language each request is answered in: the first entry of
 * {@code Accept-Language} the server speaks, Spanish when there is none or
 * none matches. Nothing is stored and no cookie is set; the SPA sends the
 * header according to the language the person chose in the interface.
 */
@Configuration
public class I18nConfig {

    /** Spanish is the source language of every text the server produces. */
    public static final Locale DEFAULT_LOCALE = Locale.forLanguageTag("es");

    @Bean
    public LocaleResolver localeResolver() {
        AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
        resolver.setDefaultLocale(DEFAULT_LOCALE);
        resolver.setSupportedLocales(List.of(DEFAULT_LOCALE, Locale.ENGLISH));
        return resolver;
    }
}
