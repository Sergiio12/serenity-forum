package com.serenity.forum.observability;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Set;

/**
 * The unified event journal: one envelope for every signal the platform
 * raises (audit, security rejections, failures) — timestamp, severity,
 * channel, actor, client address and the request correlation that ties a
 * whole chain together. Writes are defensive by design: recording an event
 * must never break the flow that raised it, so persistence runs in its own
 * transaction and failures die in the application log.
 */
@Service
public class EventJournalService {

    private static final Logger log = LoggerFactory.getLogger(EventJournalService.class);

    private static final Set<String> LEVELS = Set.of("INFO", "WARN", "ERROR");
    /** Same width as the column and as a member's email: an attempted login
     * may be recorded by the address somebody typed, not by an account name. */
    private static final int MAX_ACTOR = 120;
    private static final int MAX_CHANNEL = 24;
    private static final int MAX_IP = 45;
    private static final int MAX_ACTION = 60;
    private static final int MAX_DETAIL = 4000;
    private static final String FALLBACK_ACTION = "event";

    private final EventJournalRepository repository;
    private final UserRepository userRepository;

    public EventJournalService(EventJournalRepository repository, UserRepository userRepository) {
        this.repository = repository;
        this.userRepository = userRepository;
    }

    /**
     * Stores one event, enriching the envelope with the request context
     * (client address and correlation) when running inside a request.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String level, String channel, String actor, String action, String detail) {
        JournalEvent entry = new JournalEvent();
        entry.apply(new JournalDtos.JournalEnvelope(Instant.now(), sanitizeLevel(level),
                truncate(channel, MAX_CHANNEL, "general"), truncate(actor, MAX_ACTOR, null),
                truncate(RequestContext.clientIp().orElse(null), MAX_IP, null),
                RequestContext.correlationId().orElse(null),
                truncate(action, MAX_ACTION, FALLBACK_ACTION), truncate(detail, MAX_DETAIL, null)));
        try {
            repository.save(entry);
        } catch (RuntimeException failure) {
            log.error("No se pudo persistir el evento del diario: {}", action, failure);
        }
    }

    /**
     * Filtered listing for the administration, newest first.
     */
    @Transactional(readOnly = true)
    public Page<JournalDtos.JournalEventDto> search(String viewer, JournalDtos.JournalFilter filter,
            int page, int size) {
        requireAdmin(viewer);
        Page<JournalEvent> result = repository.search(normalize(filter.level()), normalize(filter.channel()),
                normalize(filter.actor()), normalize(filter.ip()), normalize(filter.correlationId()),
                normalize(filter.term() == null ? null : filter.term().toLowerCase()),
                Pagination.limited(page, size));
        return result.map(EventJournalService::toDto);
    }

    private void requireAdmin(String username) {
        ForumUser admin = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede consultar el diario de eventos.");
        }
    }

    private static String sanitizeLevel(String level) {
        return level != null && LEVELS.contains(level) ? level : "INFO";
    }

    private static String normalize(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static String truncate(String value, int max, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }

    private static JournalDtos.JournalEventDto toDto(JournalEvent entry) {
        return new JournalDtos.JournalEventDto(entry.getId(), entry.getCreatedAt(), entry.getLevel(),
                entry.getChannel(), entry.getActor(), entry.getIp(), entry.getCorrelationId(),
                entry.getAction(), entry.getDetail());
    }
}
