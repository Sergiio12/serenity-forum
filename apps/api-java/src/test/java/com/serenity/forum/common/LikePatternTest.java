package com.serenity.forum.common;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class LikePatternTest {

    @Test
    void escapesTheWildcardsAndTheEscapeCharacterItself() {
        assertThat(LikePattern.literal("a_b")).isEqualTo("a!_b");
        assertThat(LikePattern.literal("100%")).isEqualTo("100!%");
        assertThat(LikePattern.literal("wow!")).isEqualTo("wow!!");
        assertThat(LikePattern.literal("!%_")).isEqualTo("!!!%!_");
        assertThat(LikePattern.literal("nube\\")).isEqualTo("nube\\");
        assertThat(LikePattern.literal("")).isEmpty();
        assertThat(LikePattern.literal(null)).isEmpty();
    }
}
