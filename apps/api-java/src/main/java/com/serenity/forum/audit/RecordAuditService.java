package com.serenity.forum.audit;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;

/**
 * The audit sections of the administration: what was deleted, the card of one row,
 * and what moved inside a window of time.
 *
 * <p>Read-only by decision (ADR 0006): these sections answer who deleted what and
 * when, and nothing else. There is no restoration and no purge here —the staff
 * restoration of a hidden thread stays where it always was, in
 * {@code ThreadAdminService}—, so a mistake made from this panel is limited to
 * reading.</p>
 *
 * <p>The gate is the ADMIN role itself, not a catalogue permission: the trail of
 * deletions cannot be delegated to a moderator by granting a key.</p>
 */
@Service
public class RecordAuditService {

    /** Ceiling of rows a page or a window may return. */
    private static final int MAX_ROWS = 200;

    private final RecordAuditRepository repository;
    private final UserRepository users;

    public RecordAuditService(RecordAuditRepository repository, UserRepository users) {
        this.repository = repository;
        this.users = users;
    }

    /**
     * Deleted rows of one entity, newest deletion first, optionally narrowed to one
     * actor and one instant.
     *
     * @param entity table name exposed by {@link #entities(String)}
     * @param actor  username of whoever deleted, or null for everybody
     * @param since  inclusive lower bound of the deletion instant, or null
     */
    @Transactional(readOnly = true)
    public Page<RecordAuditDto> deleted(String adminUsername, String entity, String actor, Instant since,
            int page, int size) {
        requireAdmin(adminUsername);
        RecordEntity kind = entity(entity);
        Long actorId = actorId(actor);
        // Same page ceiling as every listing: `number * rows` overflowed an int
        // (and the offset Spring Data validates) for a page number near 2^31.
        int number = Pagination.pageNumber(page);
        int rows = Math.min(Math.max(size, 1), MAX_ROWS);
        List<RecordAuditDto> items = repository.deleted(kind, actorId, since, rows, (long) number * rows);
        return new PageImpl<>(items, PageRequest.of(number, rows), repository.countDeleted(kind, actorId, since));
    }

    /**
     * The audit card of one row, whether the application can still load it or not.
     */
    @Transactional(readOnly = true)
    public RecordAuditDto record(String adminUsername, String entity, long id) {
        requireAdmin(adminUsername);
        return repository.find(entity(entity), id)
                .orElseThrow(() -> new NotFoundException("Registro", entity + "/" + id));
    }

    /**
     * Rows modified since an instant, deleted or not, newest first.
     */
    @Transactional(readOnly = true)
    public List<RecordAuditDto> changes(String adminUsername, String entity, Instant since, int limit) {
        requireAdmin(adminUsername);
        return repository.changed(entity(entity), since, Math.min(Math.max(limit, 1), MAX_ROWS));
    }

    /**
     * The revisions of one record: every version of the row with its author and its
     * instant, newest first. The history of a deleted row is the point of the
     * sections —it is the only place where it can still be read—.
     */
    @Transactional(readOnly = true)
    public List<RecordRevisionDto> history(String adminUsername, String entity, long id, int limit) {
        requireAdmin(adminUsername);
        RecordEntity kind = entity(entity);
        // The card is asked for first: a row that never existed answers 404 instead of
        // an empty history, which is the same lie told more quietly.
        repository.find(kind, id).orElseThrow(() -> new NotFoundException("Registro", entity + "/" + id));
        return repository.history(kind, id, Math.min(Math.max(limit, 1), MAX_ROWS));
    }

    /**
     * What can be inspected, for the selector of the panel.
     */
    @Transactional(readOnly = true)
    public List<RecordEntityDto> entities(String adminUsername) {
        requireAdmin(adminUsername);
        return Arrays.stream(RecordEntity.values())
                .map(kind -> new RecordEntityDto(kind.table(), kind.title()))
                .toList();
    }

    private void requireAdmin(String username) {
        ForumUser admin = users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Miembro", username));
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo los administradores pueden consultar la pista de registros.");
        }
    }

    private RecordEntity entity(String table) {
        return RecordEntity.of(table)
                .orElseThrow(() -> new NotFoundException("Entidad auditada", table));
    }

    /** A member that does not exist has deleted nothing: the filter matches no row. */
    private Long actorId(String actor) {
        if (actor == null || actor.isBlank()) {
            return null;
        }
        return users.findByUsername(actor).map(ForumUser::getId).orElse(-1L);
    }
}
