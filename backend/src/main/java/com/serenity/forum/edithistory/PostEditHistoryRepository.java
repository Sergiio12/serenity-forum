package com.serenity.forum.edithistory;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * Data access for post edit history revisions.
 */
public interface PostEditHistoryRepository extends JpaRepository<PostEditHistory, Long> {

    List<PostEditHistory> findByPostIdOrderByEditedAtDesc(Long postId);
}
