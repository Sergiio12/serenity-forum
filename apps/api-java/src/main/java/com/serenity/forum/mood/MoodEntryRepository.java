package com.serenity.forum.mood;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Data access for the private mood journal. */
public interface MoodEntryRepository extends JpaRepository<MoodEntry, Long> {

    Optional<MoodEntry> findByUserIdAndEntryDate(Long userId, LocalDate entryDate);

    /** The member's entries of the last N days, oldest first, for the widget strip. */
    @Query("select m from MoodEntry m where m.user.id = :userId and m.entryDate > :since "
            + "order by m.entryDate asc")
    List<MoodEntry> findRecent(@Param("userId") Long userId, @Param("since") LocalDate since,
            Pageable pageable);

    /** Every logged day of the member, newest first, for streak calculations. */
    @Query("select m.entryDate from MoodEntry m where m.user.id = :userId order by m.entryDate desc")
    List<LocalDate> findDatesByUserId(@Param("userId") Long userId);

    /** The whole diary of a member, oldest first, for their data export. */
    List<MoodEntry> findByUserIdOrderByEntryDateAsc(Long userId, Pageable pageable);
}
