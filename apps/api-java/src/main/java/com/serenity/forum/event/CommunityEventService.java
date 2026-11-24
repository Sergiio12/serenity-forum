package com.serenity.forum.event;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserMapper;
import java.net.URI;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.Locale;
import java.util.Map;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Business rules for the public calendar and its staff editor. */
@Service
public class CommunityEventService {

    private final CommunityEventRepository eventRepository;
    private final UserRepository userRepository;
    private final CommunityEventRefs eventRefs;
    private final UserMapper userMapper;
    private final AuditService audit;

    public CommunityEventService(CommunityEventRepository eventRepository, UserRepository userRepository,
            CommunityEventRefs eventRefs, UserMapper userMapper,
            AuditService audit) {
        this.audit = audit;
        this.eventRepository = eventRepository;
        this.userRepository = userRepository;
        this.eventRefs = eventRefs;
        this.userMapper = userMapper;
    }

    /** Lists entries intersecting a UTC calendar month, oldest first. */
    @Transactional(readOnly = true)
    public PageResponse<CommunityEventDto> list(Integer year, Integer month, int page, int size) {
        YearMonth selected = selectedMonth(year, month);
        Instant from = selected.atDay(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant until = selected.plusMonths(1).atDay(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        Page<CommunityEvent> events = eventRepository.findVisibleBetween(from, until, Pagination.limited(page, size));
        // The organizer cards of the whole page from one settings read.
        Map<Long, MemberCardDto> organizers = userMapper.toCards(
                events.getContent().stream().map(CommunityEvent::getOrganizer).toList());
        return PageResponse.from(events.map(event -> toDto(event, organizers.get(event.getOrganizer().getId()))));
    }

    /** Reads one visible event by its public reference. */
    @Transactional(readOnly = true)
    public CommunityEventDto get(String ref) {
        return toDto(requireEvent(eventRefs.idOf(ref)));
    }

    /** Creates an entry and attributes it to the staff member who published it. */
    @Transactional
    public CommunityEventDto create(String username, CreateCommunityEventRequest request) {
        ForumUser organizer = requireStaff(username);
        validateDates(request.startsAt(), request.endsAt());
        CommunityEvent event = new CommunityEvent();
        event.setOrganizer(organizer);
        apply(event, request.title(), request.description(), request.startsAt(), request.endsAt(),
                request.location(), request.meetingUrl());
        event.setCancelled(Boolean.TRUE.equals(request.cancelled()));
        eventRepository.save(event);
        audit.record(organizer.getUsername(), "event_published", describe(event));
        return toDto(event);
    }

    /** Updates an entry without changing its original organizer. */
    @Transactional
    public CommunityEventDto update(String username, String ref, UpdateCommunityEventRequest request) {
        ForumUser editor = requireStaff(username);
        CommunityEvent event = requireEvent(eventRefs.idOf(ref));
        validateDates(request.startsAt(), request.endsAt());
        apply(event, request.title(), request.description(), request.startsAt(), request.endsAt(),
                request.location(), request.meetingUrl());
        if (request.cancelled() != null) {
            event.setCancelled(request.cancelled());
        }
        audit.record(editor.getUsername(), "event_updated", describe(event));
        return toDto(event);
    }

    /** Hides an entry from all public month listings while retaining its audit trail. */
    @Transactional
    public void delete(String username, String ref) {
        ForumUser actor = requireStaff(username);
        CommunityEvent event = requireEvent(eventRefs.idOf(ref));
        event.markDeleted(actor.getId());
        audit.record(actor.getUsername(), "event_deleted", describe(event));
    }

    /**
     * What the security trail keeps of a calendar change (S-108): the public
     * reference, the title and the start, enough to find the row and its
     * revisions; never the description or the meeting link.
     */
    private String describe(CommunityEvent event) {
        return "Evento " + event.getPublicKey() + " «" + event.getTitle() + "» (" + event.getStartsAt()
                + (event.isCancelled() ? ", cancelado)" : ")");
    }

    private CommunityEvent requireEvent(Long id) {
        return eventRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("El evento no existe."));
    }

    private ForumUser requireStaff(String username) {
        if (username == null || username.isBlank()) {
            throw new ForbiddenException("Debes iniciar sesión para gestionar el calendario.");
        }
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new ForbiddenException("No tienes permiso para gestionar el calendario."));
        if (!user.isStaff()) {
            throw new ForbiddenException("Solo el equipo puede gestionar el calendario.");
        }
        return user;
    }

    private static YearMonth selectedMonth(Integer year, Integer month) {
        if (year == null && month == null) {
            return YearMonth.now(ZoneOffset.UTC);
        }
        if (year == null || month == null) {
            throw new BadRequestException("El año y el mes deben enviarse juntos.");
        }
        try {
            return YearMonth.of(year, month);
        } catch (DateTimeException exception) {
            throw new BadRequestException("El mes solicitado no es válido.");
        }
    }

    private static void validateDates(Instant startsAt, Instant endsAt) {
        if (endsAt != null && !endsAt.isAfter(startsAt)) {
            throw new BadRequestException("La hora de finalización debe ser posterior al inicio.");
        }
    }

    private static void apply(CommunityEvent event, String title, String description, Instant startsAt,
            Instant endsAt, String location, String meetingUrl) {
        event.setTitle(title.trim());
        event.setDescription(description.trim());
        event.setStartsAt(startsAt);
        event.setEndsAt(endsAt);
        event.setLocation(blankAsNull(location));
        event.setMeetingUrl(normalizeUrl(meetingUrl));
    }

    private static String blankAsNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    private static String normalizeUrl(String value) {
        String url = blankAsNull(value);
        if (url == null) {
            return null;
        }
        String lower = url.toLowerCase(Locale.ROOT);
        if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
            throw new BadRequestException("El enlace de la reunión debe empezar por http:// o https://.");
        }
        try {
            URI parsed = URI.create(url);
            if (parsed.getHost() == null) {
                throw new IllegalArgumentException("host");
            }
        } catch (IllegalArgumentException exception) {
            throw new BadRequestException("El enlace de la reunión no es válido.");
        }
        return url;
    }

    private CommunityEventDto toDto(CommunityEvent event) {
        return toDto(event, userMapper.toCard(event.getOrganizer()));
    }

    private CommunityEventDto toDto(CommunityEvent event, MemberCardDto organizer) {
        return new CommunityEventDto(event.getPublicKey(), event.getTitle(), event.getDescription(),
                event.getStartsAt(), event.getEndsAt(), event.getLocation(), event.getMeetingUrl(),
                event.isCancelled(), organizer);
    }
}
