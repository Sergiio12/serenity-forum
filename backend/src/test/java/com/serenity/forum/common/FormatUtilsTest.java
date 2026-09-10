package com.serenity.forum.common;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Unit tests for the shared formatting helpers.
 */
class FormatUtilsTest {

    @Test
    void buildsSlugFromSpanishTitles() {
        assertThat(FormatUtils.toSlug("¡Hola, mundo!")).isEqualTo("hola-mundo");
        assertThat(FormatUtils.toSlug("Ansiedad y estrés")).isEqualTo("ansiedad-y-estres");
        assertThat(FormatUtils.toSlug("¿Cómo dormir mejor?")).isEqualTo("como-dormir-mejor");
    }

    @Test
    void fallsBackToGenericSlugForEmptyTitles() {
        assertThat(FormatUtils.toSlug("???")).isEqualTo("hilo");
    }

    @Test
    void collapsesWhitespaceIntoASingleLineExcerpt() {
        assertThat(FormatUtils.excerpt("  primera\n\n  segunda   linea  ", 100))
                .isEqualTo("primera segunda linea");
        assertThat(FormatUtils.excerpt(null, 100)).isEmpty();
        assertThat(FormatUtils.excerpt("   ", 100)).isEmpty();
    }

    @Test
    void cutsLongTextAtTheLimitAndMarksTheCut() {
        assertThat(FormatUtils.excerpt("abc", 3)).isEqualTo("abc");
        assertThat(FormatUtils.excerpt("abcd", 3)).isEqualTo("abc…");
        assertThat(FormatUtils.excerpt("abcd", 3)).hasSize(4);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> FormatUtils.excerpt("texto", 0))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void detectsOnlineMembers() {
        assertThat(FormatUtils.isOnline(Instant.now())).isTrue();
        assertThat(FormatUtils.isOnline(Instant.now().minusSeconds(3600))).isFalse();
        assertThat(FormatUtils.isOnline(null)).isFalse();
    }
}
