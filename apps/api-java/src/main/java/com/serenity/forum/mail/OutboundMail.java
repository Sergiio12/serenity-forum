package com.serenity.forum.mail;

/**
 * The outbound mail port (ADR 0024). The application composes messages and
 * hands them here; how they leave the server is an adapter's business. There
 * is an SMTP adapter, an "off" adapter for installations without a relay, and
 * a recording one in the tests.
 */
public interface OutboundMail {

    /** Whether messages can actually leave. The UI hides the option when false. */
    boolean available();

    /**
     * Sends one message, synchronously.
     *
     * @throws MailDeliveryException when the relay rejects it or cannot be reached
     * @throws IllegalStateException when {@link #available()} is false
     */
    void send(OutboundMessage message);
}
