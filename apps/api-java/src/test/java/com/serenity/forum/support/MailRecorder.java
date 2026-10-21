package com.serenity.forum.support;

import com.serenity.forum.mail.MailDeliveryException;
import com.serenity.forum.mail.OutboundMail;
import com.serenity.forum.mail.OutboundMessage;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The outbound mail adapter of the test context: an installation "with mail"
 * whose relay is a list. Tests read the confirmation link from here and can
 * make the relay refuse to see what the application does with a failure.
 */
public class MailRecorder implements OutboundMail {

    private final List<OutboundMessage> sent = new CopyOnWriteArrayList<>();
    private final AtomicBoolean refusing = new AtomicBoolean(false);

    @Override
    public boolean available() {
        return true;
    }

    @Override
    public void send(OutboundMessage message) {
        if (refusing.get()) {
            throw new MailDeliveryException("relé de pruebas cerrado", null);
        }
        sent.add(message);
    }

    public List<OutboundMessage> sent() {
        return List.copyOf(sent);
    }

    /** The messages addressed to {@code to}, oldest first. */
    public List<OutboundMessage> sentTo(String to) {
        return sent.stream().filter(message -> message.to().equals(to)).toList();
    }

    public void clear() {
        sent.clear();
    }

    public void refuse(boolean refuse) {
        refusing.set(refuse);
    }
}
