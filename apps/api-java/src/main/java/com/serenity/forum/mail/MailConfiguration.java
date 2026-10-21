package com.serenity.forum.mail;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Chooses the outbound mail adapter from the configuration. The decision is
 * explicit here rather than left to Spring Boot's auto-configuration because
 * an empty {@code host} must mean "off", not "a sender pointing nowhere".
 * Tests override the bean with a recording one marked {@code @Primary}.
 */
@Configuration
public class MailConfiguration {

    private static final Logger log = LoggerFactory.getLogger(MailConfiguration.class);

    @Bean
    public OutboundMail outboundMail(MailProperties properties, MailMetrics metrics) {
        if (!properties.configured()) {
            log.info("Correo saliente apagado: sin serenity.mail.host, el resumen semanal no se ofrece.");
            return new DisabledOutboundMail();
        }
        log.info("Correo saliente por SMTP {}:{} (starttls={}, remitente={}).", properties.host(),
                properties.port(), properties.starttls(), properties.from());
        return new MeteredOutboundMail(new SmtpOutboundMail(properties), metrics);
    }
}
