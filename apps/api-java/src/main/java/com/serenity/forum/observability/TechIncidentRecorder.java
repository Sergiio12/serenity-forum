package com.serenity.forum.observability;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.InetAddress;
import java.net.UnknownHostException;

/**
 * Decides which failures become technical signals, and hands them to
 * {@link TechSignalEmitter}.
 *
 * <p>This class replaces the write half of the old {@code SystemLogService}. The
 * difference is not cosmetic: it holds no repository, opens no transaction and
 * writes no table. Everything it decides is queued for the external audit
 * service and forgotten, so a failure of that service cannot affect the request
 * and a copy of the forum's database cannot reveal the incident history.
 *
 * <p>What counts as an incident is still decided here, in one place, rather than
 * being spread across the controllers. That part of the design was right and is
 * kept.
 */
@Service
public class TechIncidentRecorder {

    private final TechSignalEmitter emitter;

    private final String host;

    public TechIncidentRecorder(TechSignalEmitter emitter) {
        this.emitter = emitter;
        this.host = resolveHost();
    }

    /**
     * Captures an exception about to leave the API as an HTTP problem.
     *
     * <p>Five hundreds are errors; security rejections and rate limits are
     * warnings; everything else is ignored. The threshold is the same one the old
     * writer used, so the signal-to-noise ratio of the audit service does not
     * change just because the storage moved.
     */
    public void capture(Exception ex, int status, String path, String httpMethod) {
        if (status < 500 && status != 429 && status != 401 && status != 403) {
            return;
        }
        String level = status >= 500 ? "ERROR" : "WARN";
        String source = status == 401 || status == 403 || status == 429 ? "security" : "api";
        String message = ex.getClass().getSimpleName() + ": "
                + (ex.getMessage() == null ? "sin mensaje" : ex.getMessage());
        emitter.emit(new TechSignal(level, source, message, stackOf(ex), currentActor(), path,
                httpMethod, status, ObservabilityContext.correlationId().orElse(null), host));
    }

    /**
     * Filter-level rejections (anonymous access, missing roles) recorded by the
     * security configuration. There is usually no actor to name.
     */
    public void captureFilterReject(int status, String path, String httpMethod, Exception ex) {
        String reason = status == 401 ? "Acceso anónimo a zona protegida" : "Permiso insuficiente";
        emitter.emit(new TechSignal("WARN", "security", reason + " — " + path,
                ex == null ? null : ex.toString(), null, path, httpMethod, status,
                ObservabilityContext.correlationId().orElse(null), host));
    }

    /**
     * Records an anomaly raised somewhere other than an HTTP boundary, such as a
     * scheduled task.
     */
    public void record(String level, String source, String message, String detail) {
        emitter.emit(new TechSignal(level, source, message, detail, null, null, null, null,
                ObservabilityContext.correlationId().orElse(null), host));
    }

    /**
     * The signed-in user, or {@code null} for an anonymous request.
     *
     * <p>The anonymous marker is filtered out because {@code anonymousUser} is
     * not a user: recording it as one would put a name in the console that does
     * not belong to anybody.
     */
    private static String currentActor() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth.getName() == null
                || "anonymousUser".equals(auth.getName())) {
            return null;
        }
        return auth.getName();
    }

    /**
     * The instance name, so that a deployment with several replicas can tell
     * which one is failing.
     *
     * <p>Resolved once at construction: asking the platform for the local host on
     * every incident would add a lookup to the failure path, which is exactly
     * where the application can least afford extra work.
     */
    private static String resolveHost() {
        try {
            return InetAddress.getLocalHost().getHostName();
        } catch (UnknownHostException failure) {
            return "desconocido";
        }
    }

    private static String stackOf(Throwable ex) {
        StringWriter buffer = new StringWriter();
        ex.printStackTrace(new PrintWriter(buffer));
        return buffer.toString();
    }
}
