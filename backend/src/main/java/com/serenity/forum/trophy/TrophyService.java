package com.serenity.forum.trophy;

import com.serenity.forum.user.ForumUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

/**
 * Awards trophies automatically when members hit milestones and keeps trophy points up to date.
 */
@Service
public class TrophyService {

    private final TrophyRepository trophyRepository;
    private final UserTrophyRepository userTrophyRepository;

    public TrophyService(TrophyRepository trophyRepository, UserTrophyRepository userTrophyRepository) {
        this.trophyRepository = trophyRepository;
        this.userTrophyRepository = userTrophyRepository;
    }

    /**
     * Creates the default trophy catalogue if it is empty. Invoked on application startup.
     */
    @Transactional
    public void seedDefaultDefinitions() {
        if (trophyRepository.count() > 0) {
            return;
        }
        trophyRepository.save(trophy("FIRST_MESSAGE", "Primer mensaje", "Has publicado tu primer mensaje.", 5,
                TrophyMetric.POSTS, 1));
        trophyRepository.save(trophy("CHATTER", "Charlatán", "Has publicado 10 mensajes.", 10, TrophyMetric.POSTS, 10));
        trophyRepository.save(trophy("CONVERSATIONALIST", "Conversador", "Has publicado 50 mensajes.", 20,
                TrophyMetric.POSTS, 50));
        trophyRepository.save(trophy("VOICE", "Voz de la comunidad", "Has publicado 100 mensajes.", 25,
                TrophyMetric.POSTS, 100));
        trophyRepository.save(trophy("PILLAR", "Pilar de la comunidad", "Has publicado 250 mensajes.", 40,
                TrophyMetric.POSTS, 250));
        trophyRepository.save(trophy("FIRST_LIKE", "Primer me gusta", "Alguien ha agradecido tu primer mensaje.", 5,
                TrophyMetric.LIKES_RECEIVED, 1));
        trophyRepository.save(trophy("LIKED", "Apreciado", "Has recibido 10 me gusta.", 10,
                TrophyMetric.LIKES_RECEIVED, 10));
        trophyRepository.save(trophy("APPRECIATED", "Valorado", "Has recibido 50 me gusta.", 20,
                TrophyMetric.LIKES_RECEIVED, 50));
        trophyRepository.save(trophy("BEACON", "Luz en la comunidad", "Has recibido 100 me gusta.", 30,
                TrophyMetric.LIKES_RECEIVED, 100));
        trophyRepository.save(trophy("SUPPORTER", "Gran apoyo", "Has recibido 250 me gusta.", 40,
                TrophyMetric.LIKES_RECEIVED, 250));
    }

    /**
     * Reviews the member counters and awards every trophy whose threshold has been reached.
     *
     * @return the list of trophies awarded during this call, possibly empty
     */
    @Transactional
    public List<TrophyDefinition> awardNewTrophies(ForumUser user) {
        List<TrophyDefinition> newlyAwarded = new ArrayList<>();
        for (TrophyDefinition definition : trophyRepository.findAll()) {
            if (matches(definition, user) && !userTrophyRepository.existsByUserIdAndDefinitionId(user.getId(),
                    definition.getId())) {
                UserTrophy trophy = new UserTrophy();
                trophy.setUser(user);
                trophy.setDefinition(definition);
                userTrophyRepository.save(trophy);
                newlyAwarded.add(definition);
            }
        }
        if (!newlyAwarded.isEmpty()) {
            user.setTrophyPoints(computePoints(user));
        }
        return newlyAwarded;
    }

    /**
     * Lists the full trophy catalogue ordered by metric and threshold.
     */
    @Transactional(readOnly = true)
    public List<TrophyDto> listDefinitions() {
        return trophyRepository.findAll().stream()
                .sorted((a, b) -> {
                    int byMetric = a.getMetric().compareTo(b.getMetric());
                    return byMetric != 0 ? byMetric : Long.compare(a.getThreshold(), b.getThreshold());
                })
                .map(TrophyService::toDto)
                .toList();
    }

    /**
     * Lists the trophies earned by a member, most recent first.
     */
    @Transactional(readOnly = true)
    public List<UserTrophyDto> listEarnedByUser(ForumUser user) {
        return userTrophyRepository.findByUserIdOrderByAwardedAtDesc(user.getId()).stream()
                .map(earned -> new UserTrophyDto(earned.getDefinition().getCode(), earned.getDefinition().getTitle(),
                        earned.getDefinition().getPoints(), earned.getAwardedAt()))
                .toList();
    }

    private boolean matches(TrophyDefinition definition, ForumUser user) {
        long value = definition.getMetric() == TrophyMetric.POSTS ? user.getPostCount() : user.getLikesReceived();
        return value >= definition.getThreshold();
    }

    private int computePoints(ForumUser user) {
        return userTrophyRepository.findByUserIdOrderByAwardedAtDesc(user.getId()).stream()
                .mapToInt(earned -> earned.getDefinition().getPoints())
                .sum();
    }

    private static TrophyDefinition trophy(String code, String title, String description, int points,
            TrophyMetric metric, long threshold) {
        TrophyDefinition definition = new TrophyDefinition();
        definition.setCode(code);
        definition.setTitle(title);
        definition.setDescription(description);
        definition.setPoints(points);
        definition.setMetric(metric);
        definition.setThreshold(threshold);
        return definition;
    }

    private static TrophyDto toDto(TrophyDefinition definition) {
        return new TrophyDto(definition.getCode(), definition.getTitle(), definition.getDescription(),
                definition.getPoints(), definition.getMetric(), definition.getThreshold());
    }
}
