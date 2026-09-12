package com.serenity.forum.prefix;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * Data access for thread prefixes.
 */
public interface ThreadPrefixRepository extends JpaRepository<ThreadPrefix, Long> {

    Optional<ThreadPrefix> findByPrefixKey(String prefixKey);

    List<ThreadPrefix> findAllByOrderByDisplayOrderAsc();
}
