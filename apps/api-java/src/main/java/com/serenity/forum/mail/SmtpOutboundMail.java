package com.serenity.forum.mail;

import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import java.nio.charset.StandardCharsets;
import java.util.Properties;

/**
 * The SMTP adapter, over Spring's {@link JavaMailSenderImpl}. Plain text only
 * and UTF-8; the unsubscribe URL also travels as {@code List-Unsubscribe} so
 * mail clients can offer their own button (RFC 2369 / 8058).
 */
public final class SmtpOutboundMail implements OutboundMail {

    private static final int CONNECT_TIMEOUT_MS = 5_000;
    private static final int IO_TIMEOUT_MS = 10_000;

    private final JavaMailSenderImpl sender;
    private final String from;

    public SmtpOutboundMail(MailProperties properties) {
        this.from = properties.from();
        this.sender = new JavaMailSenderImpl();
        sender.setHost(properties.host());
        sender.setPort(properties.port());
        sender.setDefaultEncoding(StandardCharsets.UTF_8.name());
        if (!properties.username().isEmpty()) {
            sender.setUsername(properties.username());
            sender.setPassword(properties.password());
        }
        Properties props = sender.getJavaMailProperties();
        props.put("mail.smtp.auth", String.valueOf(!properties.username().isEmpty()));
        props.put("mail.smtp.starttls.enable", String.valueOf(properties.starttls()));
        props.put("mail.smtp.starttls.required", String.valueOf(properties.starttls()));
        props.put("mail.smtp.connectiontimeout", String.valueOf(CONNECT_TIMEOUT_MS));
        props.put("mail.smtp.timeout", String.valueOf(IO_TIMEOUT_MS));
        props.put("mail.smtp.writetimeout", String.valueOf(IO_TIMEOUT_MS));
    }

    @Override
    public boolean available() {
        return true;
    }

    @Override
    public void send(OutboundMessage message) {
        try {
            sender.send(mimeMessage -> {
                mimeMessage.setFrom(from);
                mimeMessage.setRecipients(jakarta.mail.Message.RecipientType.TO, message.to());
                mimeMessage.setSubject(message.subject(), StandardCharsets.UTF_8.name());
                mimeMessage.setText(message.text(), StandardCharsets.UTF_8.name());
                if (message.unsubscribeUrl() != null) {
                    mimeMessage.setHeader("List-Unsubscribe", "<" + message.unsubscribeUrl() + ">");
                    mimeMessage.setHeader("List-Unsubscribe-Post", "List-Unsubscribe=One-Click");
                }
                mimeMessage.setHeader("Auto-Submitted", "auto-generated");
            });
        } catch (MailException e) {
            throw new MailDeliveryException("No se pudo entregar el correo a través del relé SMTP.", e);
        }
    }
}
