package com.serenity.forum.common;

import java.util.ArrayList;
import java.util.List;

import org.junit.jupiter.api.DisplayName;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.context.support.StaticApplicationContext;
import org.springframework.web.servlet.HandlerExceptionResolver;
import org.springframework.web.servlet.mvc.method.annotation.ExceptionHandlerExceptionResolver;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.i18n.I18nConfig;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.observability.TechIncidentRecorder;
import com.serenity.forum.observability.TechSignalEmitter;
import com.serenity.forum.observability.TechSignalSender;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * The last-resort lane of {@link RestExceptionHandler}, driven through MVC.
 *
 * <p>Two cases that nothing else covered. The generic 500 is the contract every
 * client relies on when the server is at fault: a problem document, and an
 * incident emitted. The abandoned stream is its opposite —a socket that is
 * already gone— and the interesting part is not what the handler returns but
 * what MVC does with it afterwards.
 *
 * <p>That second case reproduces a real failure. {@code SseEmitter} commits the
 * response as {@code text/event-stream} before the client walks away; when the
 * handler then returned a {@code ProblemDetail}, Spring tried to render it with
 * that preset type, found no converter for it, and logged the "clean" path as a
 * WARN with a full stack trace on every closed tab. The stub controller below
 * does exactly what the emitter does to the response, so the assertion is on the
 * same code path and not on a friendlier imitation of it.
 *
 * <p>Built standalone —handler plus a stub controller, no context— because the
 * failure lives in the handler's return type and the machinery around it, and a
 * whole application adds nothing to that but seconds.
 */
class UnexpectedErrorHandlingTest {

    private final RecordingIncidents incidents = new RecordingIncidents();

    private final ServerMessages messages = new ServerMessages(new ObjectMapper());

    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new FailingController())
            .setControllerAdvice(new RestExceptionHandler(incidents, messages))
            .setLocaleResolver(new I18nConfig().localeResolver())
            .build();

    @Test
    @DisplayName("an unexpected exception is a 500 problem document and an incident")
    void unexpectedExceptionIsAProblemAndAnIncident() throws Exception {
        MvcResult result = mvc.perform(get("/boom")).andReturn();

        assertThat(result.getResponse().getStatus()).isEqualTo(500);
        assertThat(result.getResponse().getContentType()).startsWith("application/problem+json");
        assertThat(result.getResponse().getContentAsString()).contains("Error interno del servidor.");
        assertThat(incidents.captured).hasSize(1);
    }

    @Test
    @DisplayName("a unique constraint tripped by a simultaneous duplicate is a 409, not a fault (S-72)")
    void duplicateWriteIsAConflict() throws Exception {
        MvcResult result = mvc.perform(get("/twice")).andReturn();

        assertThat(result.getResponse().getStatus()).isEqualTo(409);
        assertThat(result.getResponse().getContentAsString())
                .contains("Esa operación ya se había realizado o choca con un dato existente.");
        assertThat(incidents.captured).as("the constraint doing its job is not an incident").isEmpty();
    }

    @Test
    @DisplayName("a transaction the engine aborted on a lock is a retryable 409 (ADR 0045)")
    void lockFailureIsARetryableConflict() throws Exception {
        MvcResult result = mvc.perform(get("/locked")).andReturn();

        assertThat(result.getResponse().getStatus()).isEqualTo(409);
        assertThat(result.getResponse().getHeader("Retry-After")).isEqualTo("1");
        assertThat(result.getResponse().getContentAsString())
                .contains("Otra operación estaba escribiendo lo mismo. Inténtalo de nuevo.");
        assertThat(incidents.captured).isEmpty();
    }

    @Test
    @DisplayName("a stream abandoned by the client is answered without a body and without an incident")
    void abandonedStreamIsNeitherRenderedNorRecorded() throws Exception {
        MvcResult result = mvc.perform(get("/gone").accept(MediaType.TEXT_EVENT_STREAM)).andReturn();

        assertThat(result.getResolvedException()).isInstanceOf(AsyncRequestNotUsableException.class);
        assertThat(result.getResponse().getStatus()).isEqualTo(500);
        assertThat(result.getResponse().getContentAsString())
                .as("nothing can be written to a socket that is gone")
                .isEmpty();
        assertThat(incidents.captured).as("an abandoned tab is not a server fault").isEmpty();
    }

    @Test
    @DisplayName("the abandoned-stream answer is rendered by the advice itself, not rescued downstream")
    void abandonedStreamIsRenderedByTheAdvice() throws Exception {
        // The failure this pins is not visible in the status: when the advice
        // fails to render, MVC logs a WARN and falls through to the next
        // resolver, which still produces a 500. So the observation point is the
        // fall-through itself. A resolver placed after the advice records
        // whatever reaches it; with the fix in place nothing should.
        List<Exception> fellThrough = new ArrayList<>();
        HandlerExceptionResolver sentinel = (request, response, handler, ex) -> {
            fellThrough.add(ex);
            return null;
        };
        MockMvc watched = MockMvcBuilders.standaloneSetup(new FailingController())
                .setControllerAdvice(new RestExceptionHandler(incidents, messages))
                .setLocaleResolver(new I18nConfig().localeResolver())
                .setHandlerExceptionResolvers(adviceResolver(), sentinel)
                .build();

        watched.perform(get("/gone").accept(MediaType.TEXT_EVENT_STREAM)).andReturn();

        assertThat(fellThrough)
                .as("the advice could not write its answer and MVC had to look elsewhere")
                .isEmpty();
    }

    /** The resolver MVC builds for {@code @ControllerAdvice}, wired to this handler by hand. */
    private ExceptionHandlerExceptionResolver adviceResolver() {
        StaticApplicationContext context = new StaticApplicationContext();
        context.registerBean(RestExceptionHandler.class, () -> new RestExceptionHandler(incidents, messages));
        context.refresh();
        ExceptionHandlerExceptionResolver resolver = new ExceptionHandlerExceptionResolver();
        resolver.setApplicationContext(context);
        resolver.afterPropertiesSet();
        return resolver;
    }

    /** Two routes: one that blows up, one that dies the way a closed SSE tab does. */
    @RestController
    static class FailingController {

        @GetMapping("/boom")
        String boom() {
            throw new IllegalStateException("simulated fault");
        }

        @GetMapping("/twice")
        String twice() {
            throw new org.springframework.dao.DataIntegrityViolationException("could not execute statement",
                    new java.sql.SQLException("duplicate key value violates unique constraint \"uq_follows_pair\""));
        }

        @GetMapping("/locked")
        String locked() {
            throw new org.springframework.dao.CannotAcquireLockException("deadlock detected");
        }

        @GetMapping(value = "/gone", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
        SseEmitter gone(jakarta.servlet.http.HttpServletResponse response) throws AsyncRequestNotUsableException {
            // What SseEmitter does before the first event: the type is committed
            // long before the client leaves, and it is what the handler's
            // ProblemDetail then had to be rendered as.
            response.setContentType(MediaType.TEXT_EVENT_STREAM_VALUE);
            throw new AsyncRequestNotUsableException("Broken pipe");
        }
    }

    /**
     * Records what the handler decided to report, and nothing else.
     *
     * <p>Backed by a real emitter with no sender —the same shape the application
     * has when no audit service is configured— so no thread is started and
     * nothing is delivered anywhere. {@code capture} is overridden to observe the
     * handler's decision, which is the boundary this test is about.
     */
    static class RecordingIncidents extends TechIncidentRecorder {

        final List<Exception> captured = new ArrayList<>();

        RecordingIncidents() {
            super(new TechSignalEmitter(noSender(), 1));
        }

        @Override
        public void capture(Exception ex, int status, String path, String httpMethod) {
            captured.add(ex);
        }

        /** An empty provider: {@code getIfAvailable()} yields null, as in a bare deployment. */
        private static ObjectProvider<TechSignalSender> noSender() {
            return new DefaultListableBeanFactory().getBeanProvider(TechSignalSender.class);
        }
    }
}
