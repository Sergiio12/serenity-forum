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
    void detectsOnlineMembers() {
        assertThat(FormatUtils.isOnline(Instant.now())).isTrue();
        assertThat(FormatUtils.isOnline(Instant.now().minusSeconds(3600))).isFalse();
        assertThat(FormatUtils.isOnline(null)).isFalse();
    }
}
