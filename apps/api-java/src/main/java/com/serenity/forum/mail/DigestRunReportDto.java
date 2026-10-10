package com.serenity.forum.mail;

/**
 * The outcome of one digest run, for the operator and the logs.
 *
 * @param candidates subscriptions that were due
 * @param sent       digests actually delivered to the relay
 * @param skipped    recipients with nothing to tell (no mail sent, not counted as sent)
 * @param failed     recipients whose delivery the relay refused
 */
public record DigestRunReportDto(int candidates, int sent, int skipped, int failed) {
}
