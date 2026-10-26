package com.serenity.forum.automod;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;

/**
 * Administration of the automoderation rules and screening of new messages
 * against them. Every change to the ruleset is audited, and a rule only ever
 * holds or refuses content: it never deletes anything on its own.
 */
@Service
public class WordFilterService {

    private static final String TARGET = "AUTOMODERACIÓN";

    /** What every surface answers when a {@code BLOCK} rule matches. */
    public static final String BLOCKED_MESSAGE =
            "Tu mensaje contiene una expresión no permitida por las normas del foro.";

    private final WordFilterRepository repository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final WordFilterHitCounter hits;
    private final AuditService audit;

    public WordFilterService(WordFilterRepository repository, UserRepository userRepository,
            ModerationService moderationService, WordFilterHitCounter hits, AuditService audit) {
        this.repository = repository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.hits = hits;
        this.audit = audit;
    }

    /**
     * Every rule, newest first, with how many messages each one has caught.
     */
    @Transactional(readOnly = true)
    public List<WordFilterDto> list() {
        return repository.findAllByOrderByCreatedAtDesc().stream().map(WordFilterService::toDto).toList();
    }

    /**
     * Adds a rule. Patterns are stored lowercased, so «SPAM» and «spam» are the
     * same rule and cannot be created twice.
     */
    @Transactional
    public WordFilterDto create(String adminUsername, WordFilterRequest request) {
        String pattern = WordMatcher.normalize(request.pattern());
        if (pattern.isBlank()) {
            throw new BadRequestException("El patrón no puede quedar vacío.");
        }
        if (repository.findByPattern(pattern).isPresent()) {
            throw new ConflictException("Ya existe un filtro para esa expresión.");
        }
        ForumUser admin = requireUser(adminUsername);
        // A removed rule still owns its pattern, so recreating it restores that row and
        // keeps one trail per rule instead of a pile of duplicates.
        if (repository.revive(pattern, request.action().name(), admin.getId(), Instant.now()) > 0) {
            WordFilter revived = repository.findByPattern(pattern)
                    .orElseThrow(() -> new ConflictException("Ya existe un filtro para esa expresión."));
            moderationService.log(adminUsername, ModAction.WORD_FILTER_CREATED, TARGET, pattern,
                    "Filtro de palabras recuperado (" + request.action() + ")");
            return toDto(revived);
        }
        WordFilter saved = repository.save(new WordFilter(pattern, request.action(), admin));
        moderationService.log(adminUsername, ModAction.WORD_FILTER_CREATED, TARGET, pattern,
                "Filtro de palabras creado (" + request.action() + ")");
        return toDto(saved);
    }

    /**
     * Switches a rule on or off, keeping its history of hits.
     */
    @Transactional
    public WordFilterDto setEnabled(String adminUsername, long filterId, boolean enabled) {
        WordFilter filter = requireFilter(filterId);
        if (filter.isEnabled() == enabled) {
            return toDto(filter);
        }
        filter.setEnabled(enabled);
        repository.save(filter);
        moderationService.log(adminUsername, ModAction.WORD_FILTER_TOGGLED, TARGET, filter.getPattern(),
                enabled ? "Filtro de palabras activado" : "Filtro de palabras desactivado");
        return toDto(filter);
    }

    /**
     * Takes a rule out of the screening. The rule stops matching messages right away
     * and the row stays, so the audit trail keeps who removed it and when; recreating
     * the same pattern brings the row back instead of adding a second one.
     */
    @Transactional
    public void delete(String adminUsername, long filterId) {
        WordFilter filter = requireFilter(filterId);
        filter.markDeleted(AuditActors.currentOrNull());
        moderationService.log(adminUsername, ModAction.WORD_FILTER_REMOVED, TARGET, filter.getPattern(),
                "Filtro de palabras eliminado");
        audit.record(adminUsername, "record_deleted", "Filtro de palabras " + filterId + " retirado");
    }

    /**
     * Screens a message against the enabled rules and returns the strictest
     * verdict. Disabled rules and the staff never trip: the team writes about
     * the very things the filters look for.
     */
    @Transactional
    public Optional<WordFilterDecision> screen(String content, ForumUser author) {
        if (author != null && author.isStaff()) {
            return Optional.empty();
        }
        WordFilterAction verdict = null;
        String matched = null;
        for (WordFilter filter : repository.findByEnabledTrue()) {
            if (!WordMatcher.matches(content, filter.getPattern())) {
                continue;
            }
            hits.register(filter.getId());
            if (verdict == null || filter.getAction() == WordFilterAction.BLOCK) {
                verdict = filter.getAction();
                matched = filter.getPattern();
            }
        }
        return verdict == null ? Optional.empty() : Optional.of(new WordFilterDecision(verdict, matched));
    }

    /**
     * Screening for the surfaces that have no quarantine to hold a message in
     * (the profile wall and its comments). {@code BLOCK} refuses as anywhere
     * else; {@code QUARANTINE} cannot hold, so it refuses too and says why, the
     * way an edited opening message does. Nothing is written when it throws.
     */
    @Transactional
    public void refuseIfMatched(String content, ForumUser author) {
        Optional<WordFilterDecision> verdict = screen(content, author);
        if (verdict.isEmpty()) {
            return;
        }
        if (verdict.get().action() == WordFilterAction.BLOCK) {
            throw new BadRequestException(BLOCKED_MESSAGE);
        }
        throw new BadRequestException("Esa expresión requiere revisión del equipo y aquí no hay forma de retener "
                + "el mensaje mientras tanto: reformúlala, por favor.");
    }

    /**
     * Same, for a text that is not the body of a message: the answer names the
     * field (a signature, the tags, a poll…) so the member knows where to look.
     *
     * @param field a translatable noun phrase such as «la firma» or «las etiquetas»
     */
    @Transactional
    public void refuseIfMatched(String content, ForumUser author, MessageKey field) {
        Optional<WordFilterDecision> verdict = screen(content, author);
        if (verdict.isEmpty()) {
            return;
        }
        if (verdict.get().action() == WordFilterAction.BLOCK) {
            throw new BadRequestException("Hay una expresión no permitida por las normas del foro en {0}.", field);
        }
        throw new BadRequestException("Hay una expresión que requiere revisión del equipo en {0}, y ahí no se "
                + "puede retener mientras tanto: reformúlala, por favor.", field);
    }

    private WordFilter requireFilter(long filterId) {
        return repository.findById(filterId)
                .orElseThrow(() -> new NotFoundException("Filtro de palabras", filterId));
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private static WordFilterDto toDto(WordFilter filter) {
        return new WordFilterDto(filter.getId(), filter.getPattern(), filter.getAction().name(), filter.isEnabled(),
                filter.getHits(), filter.getAuthor() == null ? null : filter.getAuthor().getUsername(),
                filter.getCreatedAt());
    }
}
