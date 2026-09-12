package com.serenity.forum.moderation;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

/** Data access for the private staff notes about members. */
public interface MemberNoteRepository extends JpaRepository<MemberNote, Long> {

    /** Notes about one member, newest first. */
    List<MemberNote> findByUserIdOrderByCreatedAtDescIdDesc(Long userId);

    /** How many staff notes exist about one member. */
    long countByUserId(Long userId);
}
