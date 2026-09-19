package com.serenity.forum.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.serenity.forum.observability.SystemLogService;

/**
 * Translates exceptions into RFC 7807 problem responses, and feeds the
 * system log with the incidents worth persisting.
 */
@RestControllerAdvice
public class RestExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(RestExceptionHandler.class);

    private static final String TITLE_PROPERTY = "title";

    private final SystemLogService systemLogService;

    public RestExceptionHandler(SystemLogService systemLogService) {
        this.systemLogService = systemLogService;
    }

    /**
     * Handles all domain exceptions declared in this package. Rate limits
     * and server errors are recorded as anomalies.
     */
    @ExceptionHandler(ApiException.class)
    public ProblemDetail handleApiException(ApiException ex) {
        int status = ex.getStatus().value();
        if (status >= 500 || status == 429) {
            systemLogService.capture(ex, status, currentPath(), currentMethod());
        }
        return build(ex.getStatus(), ex.getMessage());
    }

    /**
     * Handles bean validation failures of request bodies.
     */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
        ProblemDetail problem = build(HttpStatus.BAD_REQUEST, "La petición contiene campos inválidos.");
        problem.setProperty("errors", ex.getBindingResult().getFieldErrors().stream()
                .map(error -> error.getField() + ": " + error.getDefaultMessage())
                .toList());
        return problem;
    }

    /**
     * Handles malformed or unreadable request bodies.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ProblemDetail handleUnreadable(HttpMessageNotReadableException ex) {
        return build(HttpStatus.BAD_REQUEST, "El cuerpo de la petición no es un JSON válido.");
    }

    /**
     * Handles failed logins: a persistent anomaly worth watching.
     */
    @ExceptionHandler(BadCredentialsException.class)
    public ProblemDetail handleBadCredentials(BadCredentialsException ex) {
        systemLogService.capture(ex, HttpStatus.UNAUTHORIZED.value(), currentPath(), currentMethod());
        return build(HttpStatus.UNAUTHORIZED, ex.getMessage());
    }

    /**
     * Handles authorization failures raised inside services.
     */
    @ExceptionHandler(AccessDeniedException.class)
    public ProblemDetail handleAccessDenied(AccessDeniedException ex) {
        systemLogService.capture(ex, HttpStatus.FORBIDDEN.value(), currentPath(), currentMethod());
        return build(HttpStatus.FORBIDDEN, "No tienes permisos para realizar esta acción.");
    }

    /**
     * Handles requests to unknown routes as clean 404s instead of 500s.
     */
    @ExceptionHandler(NoResourceFoundException.class)
    public ProblemDetail handleNoResource(NoResourceFoundException ex) {
        return build(HttpStatus.NOT_FOUND, "Recurso no encontrado.");
    }

    /**
     * Handles the responses raised with an explicit status —the plain 404 of a
     * reference that matches no public key, the 401 of a burned stream ticket—
     * so they reach the client with their own status instead of falling into
     * the 500 below.
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail handleResponseStatus(ResponseStatusException ex) {
        HttpStatus resolved = HttpStatus.resolve(ex.getStatusCode().value());
        HttpStatus status = resolved == null ? HttpStatus.INTERNAL_SERVER_ERROR : resolved;
        systemLogService.capture(ex, status.value(), currentPath(), currentMethod());
        return build(status, ex.getReason() == null ? status.getReasonPhrase() : ex.getReason());
    }

    /**
     * Fallback for unexpected errors, logged with its stack trace and
     * persisted as an ERROR incident.
     */
    @ExceptionHandler(Exception.class)
    public ProblemDetail handleUnexpected(Exception ex) {
        // A client abandoning the notification stream is everyday browser
        // life, not an incident: respond cleanly and keep the log signal high.
        if (ex instanceof AsyncRequestNotUsableException) {
            log.debug("Conexión SSE abandonada por el cliente: {}", ex.getMessage());
            return build(HttpStatus.INTERNAL_SERVER_ERROR, "Error interno del servidor.");
        }
        log.error("Error no controlado en la API", ex);
        systemLogService.capture(ex, HttpStatus.INTERNAL_SERVER_ERROR.value(), currentPath(),
                currentMethod());
        return build(HttpStatus.INTERNAL_SERVER_ERROR, "Error interno del servidor.");
    }

    private static String currentPath() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs
                ? attrs.getRequest().getRequestURI() : null;
    }

    private static String currentMethod() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs
                ? attrs.getRequest().getMethod() : null;
    }

    private ProblemDetail build(HttpStatus status, String message) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, message);
        problem.setProperty(TITLE_PROPERTY, status.getReasonPhrase());
        return problem;
    }
}
