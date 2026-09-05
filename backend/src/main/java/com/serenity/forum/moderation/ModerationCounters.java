package com.serenity.forum.moderation;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Dashboard counters for the moderation console, grouped so consumers only
 * need one dependency.
 */
@Service
public class ModerationCounters {

    private final BanRepository banRepository;
    private final AppealRepository appealRepository;
    private final UserIsolationRepository isolationRepository;
    private final UserWarningRepository warningRepository;

    public ModerationCounters(BanRepository banRepository, AppealRepository appealRepository,
            UserIsolationRepository isolationRepository, UserWarningRepository warningRepository) {
        this.banRepository = banRepository;
        this.appealRepository = appealRepository;
        this.isolationRepository = isolationRepository;
        this.warningRepository = warningRepository;
    }

    /**
     * Counts the bans currently in force.
     */
    @Transactional(readOnly = true)
    public long activeBans() {
        return banRepository.countActive(Instant.now());
    }

    /**
     * Counts the appeals awaiting a verdict.
     */
    @Transactional(readOnly = true)
    public long openAppeals() {
        return appealRepository.countByStatus(AppealStatus.PENDING);
    }

    /**
     * Counts every isolation pair in force.
     */
    @Transactional(readOnly = true)
    public long isolations() {
        return isolationRepository.count();
    }

    /**
     * Counts every warning ever issued.
     */
    @Transactional(readOnly = true)
    public long warnings() {
        return warningRepository.count();
    }
}
