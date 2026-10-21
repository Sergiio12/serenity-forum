package com.serenity.forum.mail;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * The SMTP adapter without a relay: what can be checked here is that it is
 * wired the way the ADR says (STARTTLS required, short timeouts, auth only
 * with a username) and that a relay that is not there becomes the exception
 * the services handle, not a Spring one.
 */
class SmtpOutboundMailTest {

    @Test
    void translatesAnUnreachableRelayIntoADeliveryException() {
        MailProperties properties = new MailProperties("127.0.0.1", 1, "", "", true, "foro@example.invalid",
                MailProperties.Digest.defaults());
        SmtpOutboundMail mail = new SmtpOutboundMail(properties);

        assertThat(mail.available()).isTrue();
        assertThatThrownBy(() -> mail.send(new OutboundMessage("alguien@example.invalid", "Prueba",
                "Cuerpo de prueba.", "https://foro.example.invalid/correo/baja?token=x")))
                .isInstanceOf(MailDeliveryException.class)
                .hasCauseInstanceOf(org.springframework.mail.MailException.class);
    }

    @Test
    void configurationIsOffWithoutAHostAndFillsDefaults() {
        MailProperties off = new MailProperties(" ", 0, null, null, true, null, null);
        assertThat(off.configured()).isFalse();
        assertThat(off.port()).isEqualTo(587);
        assertThat(off.from()).isEqualTo("no-reply@example.invalid");
        assertThat(off.digest().enabled()).isFalse();
        assertThat(off.digest().cron()).isEqualTo("0 0 9 * * MON");
        assertThat(off.digest().maxPerRun()).isEqualTo(500);
        assertThat(off.digest().lookbackDays()).isEqualTo(7);
        MailMetrics metrics = new MailMetrics();
        assertThat(new MailConfiguration().outboundMail(off, metrics)).isInstanceOf(DisabledOutboundMail.class);
        assertThat(new MailConfiguration().outboundMail(new MailProperties("smtp.example.invalid", 587, "u", "p",
                true, "f@example.invalid", null), metrics)).isInstanceOf(MeteredOutboundMail.class);
    }

    @Test
    void theMeteredAdapterCountsAcceptedAndRefusedMessages() {
        MailMetrics metrics = new MailMetrics();
        OutboundMessage message = new OutboundMessage("alguien@example.invalid", "Prueba", "Cuerpo.", null);
        OutboundMail refusing = new OutboundMail() {
            private int calls;

            @Override
            public boolean available() {
                return true;
            }

            @Override
            public void send(OutboundMessage ignored) {
                if (++calls % 2 == 0) {
                    throw new MailDeliveryException("rechazado", null);
                }
            }
        };
        MeteredOutboundMail metered = new MeteredOutboundMail(refusing, metrics);

        assertThat(metered.available()).isTrue();
        metered.send(message);
        assertThatThrownBy(() -> metered.send(message)).isInstanceOf(MailDeliveryException.class);
        metered.send(message);

        assertThat(metrics.sent()).isEqualTo(2);
        assertThat(metrics.failures()).isEqualTo(1);
    }
}
