package com.serenity.forum.category;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

/** Read markers of the forum nodes, one row per member and node. */
public interface ForumVisitRepository extends JpaRepository<ForumVisit, Long> {

    Optional<ForumVisit> findByUserIdAndCategorySlug(Long userId, String categorySlug);

    List<ForumVisit> findByUserId(Long userId);
}
