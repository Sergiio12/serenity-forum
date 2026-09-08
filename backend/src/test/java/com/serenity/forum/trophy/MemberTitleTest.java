package com.serenity.forum.trophy;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Unit tests for the trophy-point title ladder.
 */
class MemberTitleTest {

    @Test
    void resolvesLowestTitleForZeroPoints() {
        assertThat(MemberTitle.resolve(0)).isEqualTo(MemberTitle.NEW_MEMBER);
    }

    @Test
    void resolvesMiddleTitles() {
        assertThat(MemberTitle.resolve(15)).isEqualTo(MemberTitle.ACTIVE_MEMBER);
        assertThat(MemberTitle.resolve(44)).isEqualTo(MemberTitle.ACTIVE_MEMBER);
        assertThat(MemberTitle.resolve(45)).isEqualTo(MemberTitle.WELL_KNOWN_MEMBER);
    }

    @Test
    void resolvesHighestTitle() {
        assertThat(MemberTitle.resolve(1000)).isEqualTo(MemberTitle.FORUM_LEGEND);
    }
}
