package com.serenity.forum.common;

import com.serenity.forum.user.ForumUser;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The words a sanctioned member reads. The suspension says why, the silence
 * says until when, and both are said in Spanish and in the forum's time zone
 * whatever the locale of the machine running the application —a localized
 * formatter without a locale answers in the language of the server, and an
 * English server told members "Estás en silencio hasta el September 20, 2026".
 *
 * <p>Every deadline here is compared against an instant the test hands over: a
 * fixed date checked against the wall clock is a test that rots on the day the
 * date stops being in the future.</p>
 */
class WriteAccessTest {

    @Test
    void suspensionNamesItsReason() {
        ForumUser member = new ForumUser();
        member.setBanned(true);
        member.setBanReason("publicar fuera de tema");

        assertThatThrownBy(() -> WriteAccess.requireWritable(member))
                .isInstanceOf(ForbiddenException.class)
                .hasMessage("Tu cuenta está suspendida. Motivo: publicar fuera de tema");
    }

    @Test
    void theDeadlineOfASilenceIsSaidInSpanish() {
        ForumUser member = new ForumUser();
        // Diez de la mañana del 20 de septiembre de 2026 en Madrid: 08:00 UTC.
        Instant deadline = Instant.parse("2026-09-20T08:00:00Z");
        member.setMutedUntil(deadline);
        member.setMutedReason("tono en la conversación");

        // El instante se fija en la propia prueba: contra el reloj de pared este
        // caso pasó de verde a rojo el día en que el plazo dejó de ser futuro.
        assertThatThrownBy(() -> WriteAccess.requireWritable(member, deadline.minusSeconds(60)))
                .isInstanceOf(ForbiddenException.class)
                .hasMessage("Estás en silencio hasta el 20 de septiembre de 2026. Motivo: tono en la conversación");
    }

    @Test
    void aDeadlineCrossesTheUtcDateIntoTheCommunityZone() {
        ForumUser member = new ForumUser();
        // Las once y media de la noche del 14 en UTC son la una y media del 15 en
        // Madrid (verano, +2): el texto que lee el miembro es el de su calendario.
        Instant deadline = Instant.parse("2026-09-14T23:30:00Z");
        member.setMutedUntil(deadline);
        member.setMutedReason("tono en la conversación");

        assertThatThrownBy(() -> WriteAccess.requireWritable(member, deadline.minusSeconds(60)))
                .isInstanceOf(ForbiddenException.class)
                .hasMessage("Estás en silencio hasta el 15 de septiembre de 2026. Motivo: tono en la conversación");
    }

    @Test
    void theDeadlineItselfWritesAgain() {
        ForumUser member = new ForumUser();
        Instant deadline = Instant.parse("2026-09-20T08:00:00Z");
        member.setMutedUntil(deadline);
        member.setMutedReason("tono en la conversación");

        // "Hasta las diez" incluye las diez en punto: el plazo cumplido no calla.
        assertThatCode(() -> WriteAccess.requireWritable(member, deadline)).doesNotThrowAnyException();
        assertThatThrownBy(() -> WriteAccess.requireWritable(member, deadline.minusMillis(1)))
                .isInstanceOf(ForbiddenException.class);
    }

    @Test
    void aSilenceIsNotASuspension() {
        ForumUser member = new ForumUser();
        member.setMutedUntil(Instant.now().plus(1, ChronoUnit.HOURS));
        member.setMutedReason("tono en la conversación");

        // The lane that closes every write is the suspension, not the silence.
        assertThatCode(() -> WriteAccess.requireNotSuspended(member)).doesNotThrowAnyException();
    }

    @Test
    void anUnsanctionedMemberWrites() {
        assertThatCode(() -> WriteAccess.requireWritable(new ForumUser())).doesNotThrowAnyException();
    }

    @Test
    void anExpiredSilenceWritesAgain() {
        ForumUser member = new ForumUser();
        member.setMutedUntil(Instant.now().minus(1, ChronoUnit.MINUTES));
        member.setMutedReason("tono en la conversación");

        assertThatCode(() -> WriteAccess.requireWritable(member)).doesNotThrowAnyException();
    }
}
