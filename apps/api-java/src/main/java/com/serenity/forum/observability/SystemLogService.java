package com.serenity.forum.observability;

import com.serenity.forum.common.Pagination;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.time.Instant;
import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;

/**
 * Detection and persistence of platform errors and anomalies. The write path
 * is defensive by design: recording an incident must never break the request
 * that suffered it, so persistence runs in its own transaction and every
 * failure is swallowed after being reported to the application log.
 */
@Service
public class SystemLogService {

    private static final Logger log = LoggerFactory.getLogger(SystemLogService.class);

    private static final int MAX_MESSAGE = 500;

    private static final int MAX_DETAIL = 4000;

    private final SystemLogRepository repository;

    private final UserRepository userRepository;

    private final EventJournalService journal;
    private final AuditService audit;

    public SystemLogService(SystemLogRepository repository, UserRepository userRepository,
            EventJournalService journal, AuditService audit) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.journal = journal;
        this.audit = audit;
    }

    /**
     * Persists one anomaly. Never throws.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(SystemLogDtos.SystemLogEvent event) {
        SystemLog entry = new SystemLog();
        entry.apply(new SystemLogDtos.SystemLogEvent(event.level(), event.source(),
                truncate(event.message(), MAX_MESSAGE), truncate(event.detail(), MAX_DETAIL),
                truncate(event.username(), 20), truncate(event.path(), 300),
                truncate(event.httpMethod(), 10), event.httpStatus()));
        try {
            repository.save(entry);
        } catch (RuntimeException failure) {
            log.error("No se pudo persistir el incidente del sistema: {}", event.message(), failure);
        }
        journal.record(event.level(), "system", event.username(),
                "system." + truncate(event.source(), 40, "api"),
                event.message() + (event.detail() == null ? "" : "\n" + event.detail()));
    }

    /**
     * Captures an exception about to leave the API as an HTTP problem.
     * Five hundreds are errors, security rejections and rate limits are
     * warnings, everything else is ignored to keep the log signal high.
     */
    public void capture(Exception ex, int status, String path, String httpMethod) {
        if (status < 500 && status != 429 && status != 401 && status != 403) {
            return;
        }
        String level = status >= 500 ? "ERROR" : "WARN";
        String source = status == 401 || status == 403 || status == 429 ? "security" : "api";
        String message = ex.getClass().getSimpleName() + ": "
                + (ex.getMessage() == null ? "sin mensaje" : ex.getMessage());
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        String username = auth != null && auth.isAuthenticated() && auth.getName() != null
                && !"anonymousUser".equals(auth.getName()) ? auth.getName() : null;
        record(new SystemLogDtos.SystemLogEvent(level, source, message, stackOf(ex), username,
                path, httpMethod, status));
    }

    /**
     * Filter-level rejections (anonymous access, missing roles) recorded by
     * the security configuration. Username is unknown most of the time.
     */
    public void captureFilterReject(int status, String path, String httpMethod, Exception ex) {
        String reason = status == 401 ? "Acceso anónimo a zona protegida" : "Permiso insuficiente";
        record(new SystemLogDtos.SystemLogEvent("WARN", "security", reason + " — " + path,
                ex == null ? null : ex.toString(), null, path, httpMethod, status));
    }

    /**
     * Filtered listing for the administration, newest first.
     */
    @Transactional(readOnly = true)
    public Page<SystemLogDtos.SystemLogDto> search(String viewer, String level, String source, boolean openOnly,
            int page, int size) {
        requireAdmin(viewer);
        Page<SystemLog> result = repository.search(normalize(level), normalize(source), openOnly,
                Pagination.limited(page, size));
        return result.map(SystemLogService::toDto);
    }

    /**
     * Dashboard numbers of the last 24 hours.
     */
    @Transactional(readOnly = true)
    public SystemLogDtos.SystemLogStats stats(String viewer) {
        requireAdmin(viewer);
        Instant since = Instant.now().minusSeconds(24 * 3600);
        List<String> sources = repository.distinctSources();
        return new SystemLogDtos.SystemLogStats(
                repository.countByLevelAndCreatedAtAfter("ERROR", since),
                repository.countByLevelAndCreatedAtAfter("WARN", since),
                repository.countByCreatedAtAfter(since), repository.countByResolvedFalse(), sources);
    }

    /**
     * Marks one incident as reviewed.
     */
    @Transactional
    public SystemLogDtos.SystemLogDto resolve(String viewer, long id) {
        requireAdmin(viewer);
        SystemLog entry = repository.findById(id)
                .orElseThrow(() -> new NotFoundException("Incidente", String.valueOf(id)));
        entry.markResolved(viewer);
        SystemLog saved = repository.save(entry);
        audit.record(viewer, "systemlog_resolved",
                "#" + id + " · " + saved.getLevel() + " · " + saved.getSource());
        return toDto(saved);
    }

    /**
     * Closes every open incident at once.
     */
    @Transactional
    public int resolveAll(String viewer) {
        requireAdmin(viewer);
        List<SystemLog> open = repository.search(null, null, true,
                PageRequest.of(0, Integer.MAX_VALUE)).getContent();
        open.forEach(entry -> entry.markResolved(viewer));
        repository.saveAll(open);
        audit.record(viewer, "systemlog_resolved_all", open.size() + " incidentes cerrados");
        return open.size();
    }

    private void requireAdmin(String username) {
        ForumUser admin = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede consultar los registros del sistema.");
        }
    }

    private static SystemLogDtos.SystemLogDto toDto(SystemLog entry) {
        return new SystemLogDtos.SystemLogDto(entry.getId(), entry.getLevel(), entry.getSource(),
                entry.getMessage(), entry.getDetail(), entry.getUsername(), entry.getPath(),
                entry.getHttpMethod(), entry.getHttpStatus(), entry.isResolved(),
                entry.getResolvedBy(), entry.getCreatedAt());
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static String truncate(String value, int max, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static String stackOf(Throwable ex) {
        StringWriter buffer = new StringWriter();
        ex.printStackTrace(new PrintWriter(buffer));
        return buffer.toString();
    }

    private static String normalize(String value) {
        if (value == null || value.isBlank() || "all".equals(value)) {
            return null;
        }
        return value.trim();
    }
}
