package com.serenity.forum.poll;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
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

    public PollService(PollRepository pollRepository, PollVoteRepository pollVoteRepository,
            UserRepository userRepository, ModerationService moderationService) {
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
                    "La encuesta necesita entre " + MIN_OPTIONS + " y " + MAX_OPTIONS + " opciones distintas.");
        }
        Poll poll = new Poll();
        poll.setThread(thread);
        poll.setQuestion(question);
        poll.replaceOptions(labels);
        pollRepository.save(poll);
        return toDto(poll, null);
    }

    /**
     * Loads the poll of a thread, if it has one.
     */
    @Transactional(readOnly = true)
    public Optional<PollDto> getForThread(long threadId, String viewerUsername) {
        return pollRepository.findByThreadId(threadId).map(poll -> toDto(poll, viewerUsername));
    }

    /**
     * Casts or changes the vote of a member over the poll of a thread.
     */
    @Transactional
    public PollDto vote(long threadId, String username, Long optionId) {
        Poll poll = pollRepository.findByThreadId(threadId)
                .orElseThrow(() -> new NotFoundException("Encuesta", threadId));
        if (poll.getThread().isDeleted()) {
            throw new NotFoundException("Hilo", threadId);
        }
        if (poll.isClosed()) {
            throw new BadRequestException("La encuesta está cerrada y no admite votos.");
        }
        PollOption option = poll.getOptions().stream()
                .filter(candidate -> candidate.getId().equals(optionId))
                .findFirst()
                .orElseThrow(() -> new BadRequestException("Esa opción no pertenece a la encuesta."));
        ForumUser voter = requireUser(username);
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
        Long myVote = myVotedOptionId(poll, viewerUsername);
        long totalVotes = pollVoteRepository.countByPollId(poll.getId());
        boolean canVote = viewerUsername != null && !poll.isClosed() && !poll.getThread().isDeleted();
        return new PollDto(poll.getId(), poll.getQuestion(), poll.isClosed(),
                poll.getOptions().stream()
                        .map(option -> new PollOptionDto(option.getId(), option.getLabel(),
                                pollVoteRepository.countByOptionId(option.getId())))
                        .toList(),
                myVote, totalVotes, canVote);
    }

    private Long myVotedOptionId(Poll poll, String viewerUsername) {
        if (viewerUsername == null) {
            return null;
        }
        ForumUser viewer = userRepository.findByUsername(viewerUsername).orElse(null);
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
