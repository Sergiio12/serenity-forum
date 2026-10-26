package com.serenity.forum.poll;

import com.serenity.forum.automod.WordFilterService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Poll use cases: creating the poll of a new thread, voting with vote changes,
 * closing the poll and rendering the results.
 */
@Service
public class PollService {

    private static final int MIN_OPTIONS = 2;
    private static final int MAX_OPTIONS = 10;

    private final PollRepository pollRepository;
    private final PollVoteRepository pollVoteRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final WordFilterService wordFilters;

    public PollService(PollRepository pollRepository, PollVoteRepository pollVoteRepository,
            UserRepository userRepository, ModerationService moderationService, WordFilterService wordFilters) {
        this.wordFilters = wordFilters;
        this.pollRepository = pollRepository;
        this.pollVoteRepository = pollVoteRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
    }

    /**
     * Creates the poll of a thread, validating the question and the options.
     */
    @Transactional
    public PollDto create(ForumThread thread, CreatePollRequest request) {
        String question = request.question().trim();
        if (question.length() < 3 || question.length() > 200) {
            throw new BadRequestException("La pregunta de la encuesta debe tener entre 3 y 200 caracteres.");
        }
        List<String> labels = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (String raw : request.options()) {
            String label = raw == null ? "" : raw.trim();
            if (label.isEmpty()) {
                throw new BadRequestException("Las opciones de la encuesta no pueden quedar vacías.");
            }
            if (label.length() > 120) {
                throw new BadRequestException("Cada opción puede tener hasta 120 caracteres.");
            }
            if (!seen.add(label.toLowerCase(Locale.ROOT))) {
                throw new BadRequestException("Hay opciones repetidas en la encuesta.");
            }
            labels.add(label);
        }
        if (labels.size() < MIN_OPTIONS || labels.size() > MAX_OPTIONS) {
            throw new BadRequestException(
                    "La encuesta necesita entre {0} y {1} opciones distintas.", MIN_OPTIONS, MAX_OPTIONS);
        }
        // The question and the options are printed in the thread like any
        // message: same word filter, same exemption for the staff (S-84).
        wordFilters.refuseIfMatched(question + "\n" + String.join("\n", labels), thread.getAuthor(),
                MessageKey.of("la encuesta"));
        Poll poll = new Poll();
        poll.setThread(thread);
        poll.setQuestion(question);
        poll.replaceOptions(labels);
        pollRepository.save(poll);
        return toDto(poll, (ForumUser) null);
    }

    /**
     * Loads the poll of a thread, if it has one, as the given viewer sees it
     * ({@code null} for a visitor). The thread page resolves its reader once
     * and hands the entity down instead of having every section look the
     * same row up again.
     */
    @Transactional(readOnly = true)
    public Optional<PollDto> getForThread(long threadId, ForumUser viewer) {
        return pollRepository.findByThreadId(threadId).map(poll -> toDto(poll, viewer));
    }

    /**
     * Casts or changes the vote of a member over the poll of a thread.
     */
    @Transactional
    public PollDto vote(long threadId, String username, Long optionId) {
        Poll poll = pollRepository.findByThreadId(threadId)
                .orElseThrow(() -> new NotFoundException("Encuesta", threadId));
        ForumUser voter = requireUser(username);
        requireVisible(poll, voter, threadId);
        if (poll.isClosed()) {
            throw new BadRequestException("La encuesta está cerrada y no admite votos.");
        }
        PollOption option = poll.getOptions().stream()
                .filter(candidate -> candidate.getId().equals(optionId))
                .findFirst()
                .orElseThrow(() -> new BadRequestException("Esa opción no pertenece a la encuesta."));
        PollVote vote = pollVoteRepository.findByPollIdAndUserId(poll.getId(), voter.getId())
                .orElseGet(() -> {
                    PollVote created = new PollVote();
                    created.setPoll(poll);
                    created.setUser(voter);
                    return created;
                });
        vote.setOption(option);
        vote.setVotedAt(Instant.now());
        pollVoteRepository.save(vote);
        return toDto(poll, username);
    }

    /**
     * Closes the poll of a thread. Allowed to the thread author and to staff.
     */
    @Transactional
    public PollDto close(long threadId, String username) {
        Poll poll = pollRepository.findByThreadId(threadId)
                .orElseThrow(() -> new NotFoundException("Encuesta", threadId));
        ForumUser user = requireUser(username);
        requireVisible(poll, user, threadId);
        boolean isAuthor = poll.getThread().getAuthor().getId().equals(user.getId());
        if (!isAuthor && !user.isStaff()) {
            throw new ForbiddenException("Solo el autor del hilo o el equipo puede cerrar la encuesta.");
        }
        if (poll.isClosed()) {
            throw new BadRequestException("La encuesta ya está cerrada.");
        }
        poll.setClosed(true);
        pollRepository.save(poll);
        if (user.isStaff()) {
            moderationService.log(username, ModAction.CLOSE_POLL, "ENCUESTA", poll.getThread().getTitle(),
                    poll.getQuestion());
        }
        return toDto(poll, username);
    }

    /**
     * Renders a poll for the given viewer, or for anonymous visitors.
     */
    @Transactional(readOnly = true)
    public PollDto toDto(Poll poll, String viewerUsername) {
        ForumUser viewer = viewerUsername == null ? null : userRepository.findByUsername(viewerUsername).orElse(null);
        return toDto(poll, viewer);
    }

    /**
     * Renders a poll for an already resolved viewer ({@code null} for a
     * visitor). The tally comes in one grouped statement, whatever the
     * number of options, and the viewer's own vote in one more.
     */
    @Transactional(readOnly = true)
    public PollDto toDto(Poll poll, ForumUser viewer) {
        Long myVote = myVotedOptionId(poll, viewer);
        Map<Long, Long> tally = tallyOf(poll);
        long totalVotes = tally.values().stream().mapToLong(Long::longValue).sum();
        boolean canVote = viewer != null && !poll.isClosed() && !poll.getThread().isDeleted();
        return new PollDto(poll.getId(), poll.getQuestion(), poll.isClosed(),
                poll.getOptions().stream()
                        .map(option -> new PollOptionDto(option.getId(), option.getLabel(),
                                tally.getOrDefault(option.getId(), 0L)))
                        .toList(),
                myVote, totalVotes, canVote);
    }

    /**
     * The poll follows the visibility of its thread, with the same 404 the
     * thread page gives (S-89): a deleted thread exists for the staff only, and
     * one whose opening still waits in the quarantine only for its author and
     * the staff. Without this, a vote on a guessed id both reached a poll
     * nobody could see yet and handed back its question, options and tally.
     */
    private static void requireVisible(Poll poll, ForumUser viewer, long threadId) {
        ForumThread thread = poll.getThread();
        if (thread.isDeleted() && !viewer.isStaff()) {
            throw new NotFoundException("Hilo", threadId);
        }
        boolean author = thread.getAuthor().getId().equals(viewer.getId());
        if (thread.isAwaitingReview() && !author && !viewer.isStaff()) {
            throw new NotFoundException("Hilo", threadId);
        }
    }

    private Map<Long, Long> tallyOf(Poll poll) {
        Map<Long, Long> tally = new HashMap<>();
        for (Object[] row : pollVoteRepository.tallyByPollId(poll.getId())) {
            tally.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
        }
        return tally;
    }

    private Long myVotedOptionId(Poll poll, ForumUser viewer) {
        if (viewer == null) {
            return null;
        }
        return pollVoteRepository.findByPollIdAndUserId(poll.getId(), viewer.getId())
                .map(vote -> vote.getOption().getId())
                .orElse(null);
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}
