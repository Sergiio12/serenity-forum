package com.serenity.forum.mail;

/**
 * The adapter of an installation without a relay. It never sends; the
 * services ask {@link #available()} first and the controller answers 409 so a
 * stale client cannot leave a member waiting for a mail that will not come.
 */
public final class DisabledOutboundMail implements OutboundMail {

    @Override
    public boolean available() {
        return false;
    }

    @Override
    public void send(OutboundMessage message) {
        throw new IllegalStateException("El correo saliente no está configurado (serenity.mail.host).");
    }
}
