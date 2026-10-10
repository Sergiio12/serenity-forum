package com.serenity.forum.support;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

import com.serenity.forum.observability.TechSignalSender;

/**
 * Wires the recording transport into the test context.
 *
 * <p>The production configuration declines to create a sender unless the audit
 * service is configured, which in tests it never is. {@code @Primary} is what
 * makes this bean the one the emitter picks up, without needing bean-definition
 * overriding — which stays off, because silently overriding a bean is how a test
 * ends up exercising something other than what it claims to.
 */
@TestConfiguration
public class TestObservabilityConfig {

    /** The recorder, exposed so tests can assert on what was sent. */
    @Bean
    public TechSignalRecorder techSignalRecorder() {
        return new TechSignalRecorder();
    }

    /**
     * The transport the emitter will use.
     *
     * <p>The method name must differ from the production bean's. Spring identifies
     * a bean by name first: two definitions called {@code techSignalSender} are an
     * override, not a pair of candidates, and overriding is off — rightly, because
     * a silently replaced bean is how a test ends up exercising something other
     * than what it claims to. With distinct names they are two candidates and
     * {@code @Primary} picks this one.
     */
    @Bean
    @Primary
    public TechSignalSender recordingTechSignalSender(TechSignalRecorder recorder) {
        return recorder;
    }

    /**
     * The outbound mail port, recording instead of relaying: the suite behaves
     * as an installation with SMTP so the digest circuit can be exercised, and
     * {@code @Primary} wins over the adapter {@code MailConfiguration} builds.
     */
    @Bean
    @Primary
    public MailRecorder recordingOutboundMail() {
        return new MailRecorder();
    }
}
