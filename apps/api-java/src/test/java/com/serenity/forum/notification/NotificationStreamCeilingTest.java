package com.serenity.forum.notification;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * One account cannot hold more live streams than the ceiling: the oldest is
 * closed when a new one arrives (S-25). Releasing a slot when a tab goes
 * away needs a real response behind the emitter, so it stays with the live
 * stream tests.
 */
class NotificationStreamCeilingTest {

    @Test
    void revokingTheSessionsClosesEveryOpenStream() {
        NotificationStreamService streams = new NotificationStreamService();
        streams.subscribe("revocada");
        streams.subscribe("revocada");
        streams.subscribe("ajena");

        streams.disconnect("revocada");

        assertThat(streams.openStreams("revocada")).isZero();
        assertThat(streams.openStreams("ajena")).isEqualTo(1);
        streams.disconnect("nadie");
        streams.stop();
    }

    @Test
    void theOldestStreamGivesWayWhenAMemberOpensTooMany() {
        NotificationStreamService streams = new NotificationStreamService();

        for (int i = 0; i < NotificationStreamService.MAX_TABS_PER_MEMBER + 5; i++) {
            streams.subscribe("abierta");
        }

        assertThat(streams.openStreams("abierta")).isEqualTo(NotificationStreamService.MAX_TABS_PER_MEMBER);
        assertThat(streams.openStreams("otra")).isZero();
        streams.stop();
    }
}
