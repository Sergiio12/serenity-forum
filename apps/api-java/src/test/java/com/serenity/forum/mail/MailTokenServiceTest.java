package com.serenity.forum.mail;

import com.serenity.forum.config.AppProperties;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;

class MailTokenServiceTest {

    private static final AppProperties PROPERTIES = new AppProperties(
            new AppProperties.Jwt("un-secreto-de-pruebas-suficientemente-largo-para-hmac", 60, 30),
            new AppProperties.Cors(java.util.List.of()), false,
            new AppProperties.Security(5, 15, 10, 60, 0, 0), new AppProperties.Moderation(0),
            new AppProperties.Posting(5, 60, 30, 30, 10, 120));

    private final Instant now = Instant.parse("2026-10-10T09:00:00Z");
    private final MailTokenService service = new MailTokenService(PROPERTIES, Clock.fixed(now, ZoneOffset.UTC));

    @Test
    void roundTripsForItsPurpose() {
        String token = service.issue(MailTokenService.Purpose.CONFIRM, "nube_tinta", Duration.ofHours(1));
        assertThat(token).doesNotContain("nube_tinta", "+", "/", "=");
        assertThat(service.verify(token, MailTokenService.Purpose.CONFIRM))
                .contains(new MailTokenService.Claim(MailTokenService.Purpose.CONFIRM, "nube_tinta"));
        assertThat(service.verify(token, MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
    }

    @Test
    void rejectsExpiredTamperedAndMalformedTokens() {
        String token = service.issue(MailTokenService.Purpose.UNSUBSCRIBE, "nube_tinta", Duration.ofMinutes(5));
        MailTokenService later = new MailTokenService(PROPERTIES,
                Clock.fixed(now.plus(Duration.ofMinutes(6)), ZoneOffset.UTC));
        assertThat(later.verify(token, MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();

        String tampered = token.substring(0, token.indexOf('.') - 1) + 'A' + token.substring(token.indexOf('.'));
        assertThat(service.verify(tampered, MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
        assertThat(service.verify(token + "x", MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
        assertThat(service.verify("", MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
        assertThat(service.verify(null, MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
        assertThat(service.verify("sin-punto", MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
        assertThat(service.verify("a.b", MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
        assertThat(service.verify("x".repeat(600), MailTokenService.Purpose.UNSUBSCRIBE)).isEmpty();
    }

    @Test
    void differentSecretsDoNotTrustEachOther() {
        AppProperties other = new AppProperties(new AppProperties.Jwt("otro-secreto-distinto-igual-de-largo", 60, 30),
                PROPERTIES.cors(), false, PROPERTIES.security(), PROPERTIES.moderation(), PROPERTIES.posting());
        String token = service.issue(MailTokenService.Purpose.CONFIRM, "nube_tinta", Duration.ofHours(1));
        assertThat(new MailTokenService(other, Clock.fixed(now, ZoneOffset.UTC))
                .verify(token, MailTokenService.Purpose.CONFIRM)).isEmpty();
    }
}
