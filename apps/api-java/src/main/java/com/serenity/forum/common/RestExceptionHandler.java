package com.serenity.forum.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.observability.TechIncidentRecorder;
import com.serenity.forum.security.RequestBodyLimitFilter;

import jakarta.validation.ConstraintViolationException;

/**
 * Translates exceptions into RFC 7807 problem responses, and hands the
 * incidents worth recording to the external audit service.
 *
 * <p>Two lanes, on purpose. A malformed request —a missing parameter, a body
 * that does not parse, an {@code Accept} the route cannot satisfy— is a client
 * mistake: it answers with its own 4xx and never becomes a signal, so the
 * technical channel only ever carries server faults and security events. What
 * does get recorded is decided here, in one place, instead of being spread
 * across the controllers.
 *
 * <p>Nothing is stored in this application. The signal is queued for the audit
 * service and forgotten; see {@code TechSignalEmitter} for why that cannot
 * affect the request being handled.
 *
 * <p>Every detail goes through {@link ServerMessages} (ADR 0027): the Spanish
 * text is the key, the request's {@code Accept-Language} picks the dictionary
 * and whatever a person typed (a username, a parameter name) is an argument,
 * never part of the key.
 */
@RestControllerAdvice
public class RestExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(RestExceptionHandler.class);

    /** Namespace of the problem types a client may branch on; the name after it is the contract. */
    static final String PROBLEM_TYPE_BASE = "urn:serenity:problem:";

    private final TechIncidentRecorder incidents;
    private final ServerMessages messages;

    public RestExceptionHandler(TechIncidentRecorder incidents, ServerMessages messages) {
        this.incidents = incidents;
        this.messages = messages;
    }

    /**
     * Handles all domain exceptions declared in this package. Rate limits
     * and server errors are recorded as anomalies.
     */
    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ProblemDetail> handleApiException(ApiException ex) {
        int status = ex.getStatus().value();
        if (status >= 500 || status == 429) {
            incidents.capture(ex, status, currentPath(), currentMethod());
        }
        HttpHeaders headers = new HttpHeaders();
        // RFC 6585: a 429 may say when to come back. Seconds, never zero —the
        // limiter rounds up—, and omitted when the limit cannot tell.
        if (ex instanceof RateLimitedException limited && !limited.getRetryAfter().isZero()) {
            headers.set(HttpHeaders.RETRY_AFTER, Long.toString(limited.getRetryAfter().toSeconds()));
        }
        ProblemDetail problem = build(ex.getStatus(), ex.getTemplate(), ex.getArgs());
        if (ex.getProblemType() != null) {
            problem.setType(java.net.URI.create(PROBLEM_TYPE_BASE + ex.getProblemType()));
        }
        return new ResponseEntity<>(problem, headers, ex.getStatus());
    }

    /**
     * Handles bean validation failures of request bodies.
     */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
        ProblemDetail problem = build(HttpStatus.BAD_REQUEST, "La petición contiene campos inválidos.");
        problem.setProperty("errors", ex.getBindingResult().getFieldErrors().stream()
                .map(error -> error.getField() + ": " + messages.translate(error.getDefaultMessage()))
                .toList());
        return problem;
    }

    /**
     * Handles validation failures of request parameters and path variables
     * (Spring 6.1 reports those apart from the body ones).
     */
    @ExceptionHandler(HandlerMethodValidationException.class)
    public ProblemDetail handleParameterValidation(HandlerMethodValidationException ex) {
        ProblemDetail problem = build(HttpStatus.BAD_REQUEST, "La petición contiene parámetros inválidos.");
        // getAllErrors(), no getAllValidationResults(): este último está deprecado
        // y marcado para eliminación en Spring 6.2, y compilar con una API que se
        // va es dejar una rotura programada.
        problem.setProperty("errors", ex.getAllErrors().stream()
                .map(error -> error.getDefaultMessage() == null
                        ? error.toString() : messages.translate(error.getDefaultMessage()))
                .toList());
        return problem;
    }

    /**
     * Handles constraint violations raised outside the MVC binding cycle, so
     * they answer like the rest of the client errors instead of falling into
     * the 500 below.
     */
    @ExceptionHandler(ConstraintViolationException.class)
    public ProblemDetail handleConstraintViolation(ConstraintViolationException ex) {
        ProblemDetail problem = build(HttpStatus.BAD_REQUEST, "La petición contiene parámetros inválidos.");
        problem.setProperty("errors", ex.getConstraintViolations().stream()
                .map(violation -> violation.getPropertyPath() + ": " + messages.translate(violation.getMessage()))
                .toList());
        return problem;
    }

    /**
     * Handles a missing required query parameter. Naming it is the difference
     * between a client that can fix its request and one that has to guess.
     */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ProblemDetail handleMissingParameter(MissingServletRequestParameterException ex) {
        return build(HttpStatus.BAD_REQUEST, "Falta el parámetro obligatorio '{0}'.", ex.getParameterName());
    }

    /**
     * Handles a missing required header, with the same reasoning as above.
     */
    @ExceptionHandler(MissingRequestHeaderException.class)
    public ProblemDetail handleMissingHeader(MissingRequestHeaderException ex) {
        return build(HttpStatus.BAD_REQUEST, "Falta la cabecera obligatoria '{0}'.", ex.getHeaderName());
    }

    /**
     * Handles a parameter that does not parse into the declared type (a text
     * where an id was expected, a date in the wrong format).
     */
    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ProblemDetail handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        Object expected = ex.getRequiredType() == null
                ? MessageKey.of("esperado") : ex.getRequiredType().getSimpleName();
        return build(HttpStatus.BAD_REQUEST, "El parámetro '{0}' no tiene el tipo {1}.", ex.getName(), expected);
    }

    /**
     * Handles content negotiation failures on the response. An RSS reader or a
     * browser asking for JSON on a route that only produces XML is a client
     * mistake (406), not an incident: answering 500 here used to fill the
     * system log with server errors caused by the caller.
     */
    @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
    public ProblemDetail handleNotAcceptable(HttpMediaTypeNotAcceptableException ex) {
        return build(HttpStatus.NOT_ACCEPTABLE,
                "El recurso no está disponible en ninguno de los formatos que acepta la petición.");
    }

    /**
     * Handles a request body whose media type this API does not consume (415).
     */
    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ProblemDetail handleUnsupportedMediaType(HttpMediaTypeNotSupportedException ex) {
        return build(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                "El tipo de contenido de la petición no está soportado.");
    }

    /**
     * Keeps oversized multipart requests in the same RFC 7807 contract as
     * every other client error instead of exposing a servlet exception.
     */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ProblemDetail handleUploadTooLarge(MaxUploadSizeExceededException ex) {
        return build(HttpStatus.PAYLOAD_TOO_LARGE, "El archivo supera el límite permitido.");
    }

    /**
     * Handles a verb that the route does not implement. RFC 9110 requires the
     * {@code Allow} header on a 405, hence the response entity: a bare
     * {@link ProblemDetail} cannot carry headers.
     */
    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ProblemDetail> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex) {
        ProblemDetail problem = build(HttpStatus.METHOD_NOT_ALLOWED,
                "El método {0} no está permitido en esta ruta.", ex.getMethod());
        HttpHeaders headers = new HttpHeaders();
        if (ex.getSupportedHttpMethods() != null) {
            headers.setAllow(ex.getSupportedHttpMethods());
        }
        return new ResponseEntity<>(problem, headers, HttpStatus.METHOD_NOT_ALLOWED);
    }

    /**
     * Handles malformed or unreadable request bodies.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ProblemDetail handleUnreadable(HttpMessageNotReadableException ex) {
        // A chunked body cut by RequestBodyLimitFilter arrives wrapped by the
        // JSON converter: it is a size problem, not a syntax one.
        for (Throwable cause = ex.getCause(); cause != null; cause = cause.getCause()) {
            if (cause instanceof RequestBodyLimitFilter.BodyTooLargeException) {
                return build(HttpStatus.PAYLOAD_TOO_LARGE, "El cuerpo de la petición supera el máximo permitido.");
            }
        }
        return build(HttpStatus.BAD_REQUEST, "El cuerpo de la petición no es un JSON válido.");
    }

    /**
     * Handles failed logins: a persistent anomaly worth watching.
     */
    @ExceptionHandler(BadCredentialsException.class)
    public ProblemDetail handleBadCredentials(BadCredentialsException ex) {
        incidents.capture(ex, HttpStatus.UNAUTHORIZED.value(), currentPath(), currentMethod());
        return build(HttpStatus.UNAUTHORIZED, ex.getMessage());
    }

    /**
     * Handles authorization failures raised inside services.
     */
    @ExceptionHandler(AccessDeniedException.class)
    public ProblemDetail handleAccessDenied(AccessDeniedException ex) {
        incidents.capture(ex, HttpStatus.FORBIDDEN.value(), currentPath(), currentMethod());
        return build(HttpStatus.FORBIDDEN, "No tienes permisos para realizar esta acción.");
    }

    /**
     * The same write arriving twice at the same instant (a double click, two
     * tabs): the service checked «not yet» for both and the unique constraint
     * stopped the second one at commit. The sequential path answers 409, so
     * does this one; it is the everyday case the constraints exist for, not an
     * incident (S-72).
     */
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ProblemDetail handleDuplicateWrite(DataIntegrityViolationException ex) {
        log.warn("Escritura rechazada por una restricción de la base ({} {}): {}", currentMethod(), currentPath(),
                ex.getMostSpecificCause().getMessage());
        return build(HttpStatus.CONFLICT, "Esa operación ya se había realizado o choca con un dato existente.");
    }

    /**
     * Two writers waiting for each other, or a row lock that took too long:
     * the engine aborted this transaction so the other could finish. Nothing
     * was written; the client may simply try again (ADR 0045).
     */
    @ExceptionHandler(PessimisticLockingFailureException.class)
    public ResponseEntity<ProblemDetail> handleLockFailure(PessimisticLockingFailureException ex) {
        log.warn("Transacción abortada por un bloqueo ({} {}): {}", currentMethod(), currentPath(),
                ex.getMostSpecificCause().getMessage());
        return ResponseEntity.status(HttpStatus.CONFLICT).header(HttpHeaders.RETRY_AFTER, "1")
                .body(build(HttpStatus.CONFLICT, "Otra operación estaba escribiendo lo mismo. Inténtalo de nuevo."));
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
        incidents.capture(ex, status.value(), currentPath(), currentMethod());
        return build(status, ex.getReason() == null ? status.getReasonPhrase() : ex.getReason());
    }

    /**
     * Fallback for unexpected errors, logged with its stack trace and
     * persisted as an ERROR incident.
     */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ProblemDetail> handleUnexpected(Exception ex) {
        // A client abandoning the notification stream is everyday browser
        // life, not an incident: respond cleanly and keep the log signal high.
        if (ex instanceof AsyncRequestNotUsableException) {
            log.debug("Conexión SSE abandonada por el cliente: {}", ex.getMessage());
            // Nothing can be written: the socket is gone. Returning a problem
            // body here made Spring try to render it with the stream's own
            // Content-Type —text/event-stream, already committed— for which no
            // converter exists, and the "clean" path ended in a WARN with a
            // full stack trace on every abandoned tab. An empty response asks
            // for no rendering at all.
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
        log.error("Error no controlado en la API", ex);
        incidents.capture(ex, HttpStatus.INTERNAL_SERVER_ERROR.value(), currentPath(),
                currentMethod());
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(build(HttpStatus.INTERNAL_SERVER_ERROR, "Error interno del servidor."));
    }

    private static String currentPath() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs
                ? attrs.getRequest().getRequestURI() : null;
    }

    private static String currentMethod() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs
                ? attrs.getRequest().getMethod() : null;
    }

    /**
     * Builds the RFC 7807 document in the language of the request.
     * {@code forStatusAndDetail} already fills in {@code type}, {@code title}
     * and {@code status}: writing the title again as a property used to
     * serialize the key twice, which strict JSON clients reject (RFC 8259 asks
     * for unique member names).
     */
    private ProblemDetail build(HttpStatus status, String template, Object... args) {
        return ProblemDetail.forStatusAndDetail(status, messages.translate(template, args));
    }
}
