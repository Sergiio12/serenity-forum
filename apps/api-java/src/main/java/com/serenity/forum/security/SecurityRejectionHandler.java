package com.serenity.forum.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.serenity.forum.common.ProblemResponses;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.observability.TechIncidentRecorder;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;

import java.io.IOException;

/**
 * Answers the requests the security layer refuses: it records the refusal where
 * it belongs and writes the RFC 7807 document, so that the configuration only
 * declares *who* may enter and never *how* a refusal is reported.
 *
 * <p>Two lanes, as the journal requires. A request without a session (401) also
 * lands in the administration security trail with the client address, per the
 * anonymity requirement; a signed-in request lacking the authority (403) already
 * carries an actor and goes to the audit service as a technical signal.
 */
@Component
public class SecurityRejectionHandler {

    /** Detail of a request that carries no session at all. */
    public static final String UNAUTHENTICATED = "No autenticado.";

    /** Detail of a session that lacks the authority the route demands. */
    public static final String FORBIDDEN = "No tienes permisos.";

    private final TechIncidentRecorder incidents;
    private final AuthRejectionAuditor rejectionAuditor;
    private final ObjectMapper objectMapper;
    private final ServerMessages messages;

    public SecurityRejectionHandler(TechIncidentRecorder incidents, AuthRejectionAuditor rejectionAuditor,
            ObjectMapper objectMapper, ServerMessages messages) {
        this.incidents = incidents;
        this.rejectionAuditor = rejectionAuditor;
        this.objectMapper = objectMapper;
        this.messages = messages;
    }

    /**
     * Records the refusal and answers it with the same problem document the MVC
     * handlers produce: reason phrase as the title, {@code about:blank} type and
     * the request path as the instance.
     *
     * @param status 401 when there is no session, 403 when the authority is missing
     * @param cause  the exception the filter chain raised, kept for the log
     */
    public void reject(HttpServletRequest request, HttpServletResponse response, int status, String detail,
            Exception cause) throws IOException {
        incidents.captureFilterReject(status, request.getRequestURI(), request.getMethod(), cause);
        if (status == HttpServletResponse.SC_UNAUTHORIZED) {
            rejectionAuditor.record(request);
        } else {
            rejectionAuditor.recordForbidden(request);
        }
        // Before the DispatcherServlet there is no LocaleContext yet: read the header here.
        ProblemResponses.write(objectMapper, response, status, null,
                messages.translate(detail, messages.localeOf(request)), request.getRequestURI());
    }
}
