package com.serenity.forum.mail;

/**
 * Counts what passes through a real outbound adapter. Wrapping keeps the
 * SMTP adapter ignorant of metrics and the metrics ignorant of SMTP; the
 * disabled adapter is not wrapped because nothing passes through it.
 */
public final class MeteredOutboundMail implements OutboundMail {

    private final OutboundMail delegate;
    private final MailMetrics metrics;

    public MeteredOutboundMail(OutboundMail delegate, MailMetrics metrics) {
        this.delegate = delegate;
        this.metrics = metrics;
    }

    @Override
    public boolean available() {
        return delegate.available();
    }

    @Override
    public void send(OutboundMessage message) {
        try {
            delegate.send(message);
        } catch (RuntimeException e) {
            metrics.recordFailure();
            throw e;
        }
        metrics.recordSent();
    }
}
