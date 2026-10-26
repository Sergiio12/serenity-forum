package com.serenity.forum.user;

import com.serenity.forum.common.LikePattern;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * Persistence access for {@link ForumUser} entities.
 */
public interface UserRepository extends JpaRepository<ForumUser, Long> {

    /**
     * Members with a birth date they keep visible, for the birthday widget;
     * deleted accounts, sign-ups still waiting for their link (ADR 0035) and
     * those who switched the birthday off never appear (no settings row means
     * the default: visible).
     */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.birthDate is not null and u.deletedAt is null "
            + "and u.emailVerifiedAt is not null "
            + "and not exists (select s from UserSettings s where s.user = u and s.showBirthday = false)")
    java.util.List<ForumUser> findWithVisibleBirthDate();

    /**
     * Finds an active member by their unique username (case sensitive).
     * Deleted accounts and sign-ups that never opened their link (ADR 0035)
     * are invisible through this method: profiles, walls, follows, mentions,
     * conversations and moderation lookups all treat them as non-existent, so
     * nothing can be attached to an account that is not a member yet (S-33).
     */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.username = ?1 and u.deletedAt is null "
                    + "and u.emailVerifiedAt is not null")
    Optional<ForumUser> findByUsername(String username);

    /**
     * Same lookup, with the row locked until the transaction ends: for the
     * flows that add to a counter of the member ({@code post_count},
     * {@code likes_received}), so two simultaneous requests cannot both read
     * the old value and write it back plus one (S-71). Must be the first time
     * the member is loaded in the transaction, so the locked row is the one
     * the entity carries.
     */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.username = ?1 and u.deletedAt is null "
                    + "and u.emailVerifiedAt is not null")
    Optional<ForumUser> findByUsernameForUpdate(String username);

    /** The row of a member by identifier, locked for the transaction; see {@link #findByUsernameForUpdate}. */
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select u from ForumUser u where u.id = ?1")
    Optional<ForumUser> findByIdForUpdate(Long id);

    /**
     * The sign-up behind a username while its link is still unopened; only the
     * verification flow (activate, resend) may address a pending account.
     */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.username = ?1 and u.deletedAt is null "
                    + "and u.emailVerifiedAt is null")
    Optional<ForumUser> findPendingByUsername(String username);

    /** Case-insensitive lookup used by the member content search. */
    Optional<ForumUser> findByUsernameIgnoreCase(String username);

    /** Staff investigation: accounts sharing the address of the last access. */
    List<ForumUser> findByLastIpAndIdNotAndDeletedAtIsNull(String lastIp, Long id);

    /** Accounts whose last access came from any of the given addresses. */
    List<ForumUser> findByLastIpInAndIdNotAndDeletedAtIsNull(java.util.Collection<String> lastIps, Long id);

    /**
     * Finds any account by username, including deleted ones; used by the
     * administrator account-deletion flow only.
     */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where lower(u.username) = lower(?1)")
    Optional<ForumUser> findByUsernameIncludingDeleted(String username);

    List<ForumUser> findByUsernameIn(List<String> usernames);

    /** Open deletion requests whose reflection period ended on or before {@code cutoff} (ADR 0018). */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.deletionRequestedAt <= ?1 and u.deletedAt is null")
    List<ForumUser> findDueForDeletion(java.time.Instant cutoff);

    /** The living accounts of the team, for the notices every moderator must see. */
    List<ForumUser> findByRoleInAndDeletedAtIsNull(java.util.Collection<Role> roles);

    /**
     * Finds a member by username or email, used for logins. Deleted accounts
     * are still returned so the authentication layer can reject them with a
     * neutral message instead of leaking whether they existed.
     */
    Optional<ForumUser> findByUsernameIgnoreCaseOrEmailIgnoreCase(String username, String email);

    /** Sign-ups that never opened their link, oldest first (ADR 0035 purge). */
    List<ForumUser> findByEmailVerifiedAtIsNullAndCreatedAtBefore(Instant cutoff);

    /**
     * The most recently registered member, shown as "latest member" in the
     * site stats: a sign-up that has not opened its link yet is not announced.
     */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.deletedAt is null and u.emailVerifiedAt is not null"
                    + " order by u.createdAt desc, u.id desc")
    List<ForumUser> findLatestMembers(Pageable pageable);

    /**
     * Checks whether a username is already taken. Deleted accounts keep their
     * username reserved so nobody can impersonate them.
     */
    boolean existsByUsernameIgnoreCase(String username);

    /**
     * Checks whether an email is already registered.
     */
    boolean existsByEmailIgnoreCase(String email);

    /**
     * Searches members by username, case insensitive; used by the members
     * directory and the search page. Deleted accounts and unconfirmed
     * sign-ups (ADR 0035) are not members yet and never appear. The query is
     * taken literally: {@code %} and {@code _} are characters, not wildcards.
     */
    default Page<ForumUser> findByUsernameContainingIgnoreCase(String query, Pageable pageable) {
        return findByUsernamePattern(LikePattern.literal(query), pageable);
    }

    /** {@code LIKE} over an already escaped pattern; callers go through the {@code default} methods. */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where lower(u.username) like lower(concat('%', ?1, '%')) escape '!'"
                    + " and u.deletedAt is null and u.emailVerifiedAt is not null")
    Page<ForumUser> findByUsernamePattern(String pattern, Pageable pageable);

    /**
     * The public member total: accounts that are neither deleted nor still
     * waiting for their verification link.
     */
    @org.springframework.data.jpa.repository.Query(
            "select count(u) from ForumUser u where u.deletedAt is null and u.emailVerifiedAt is not null")
    long countMembers();

    /**
     * Counts currently suspended accounts, used by the moderation dashboard.
     */
    long countByBannedTrue();

    /**
     * Counts accounts under an active silence at the given instant.
     */
    long countByMutedUntilAfter(Instant instant);

    /**
     * Counts the active members placed above one member in the ranking: more
     * trophy points, or the same points and an earlier account (smaller id).
     * It is the same rule the leaderboard listing sorts by, so the position
     * announced on the profile and the row in the list always agree.
     */
    @org.springframework.data.jpa.repository.Query(
            "select count(u) from ForumUser u where u.deletedAt is null and u.emailVerifiedAt is not null"
            + " and (u.trophyPoints > ?1 or (u.trophyPoints = ?1 and u.id < ?2))")
    long countRankedAbove(int points, Long id);

    /**
     * Refreshes the presence stamp of a member in place. Presence is not an
     * edit: saving the entity for it stamped the member as their own last
     * editor and opened an audit revision of the account on every heartbeat
     * (one per navigation), so the revision history of a member was mostly
     * noise. A direct update touches neither the trail nor the history.
     *
     * <p>Declared transactional here because its caller is the authentication
     * filter, which runs before any service and therefore outside every
     * transaction; the repository default is read-only.</p>
     *
     * @return the number of rows written: one, or zero when the account is gone
     */
    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query(
            "update ForumUser u set u.lastSeenAt = ?2 where u.id = ?1")
    int touchLastSeen(Long id, Instant seenAt);

    /**
     * Records the section a member is viewing and refreshes their presence
     * stamp, again without an entity write (see {@link #touchLastSeen}).
     *
     * @return the number of rows written: one, or zero when the account is gone
     */
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query(
            "update ForumUser u set u.lastSection = ?2, u.lastSeenAt = ?3 where u.username = ?1")
    int recordSection(String username, String section, Instant seenAt);

    /**
     * Active members seen inside the online window, newest activity first.
     */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.lastSeenAt > ?1 and u.deletedAt is null"
                    + " order by u.lastSeenAt desc")
    List<ForumUser> findByLastSeenAtAfterOrderByLastSeenAtDesc(Instant instant, Pageable pageable);

    /**
     * Members with paging and sorting, for the public directory; deleted
     * accounts and unconfirmed sign-ups never appear.
     */
    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where u.deletedAt is null and u.emailVerifiedAt is not null")
    Page<ForumUser> findAllActive(Pageable pageable);

    /**
     * The directory narrowed to one step of the ladder: members whose points
     * lie in {@code [min, maxExclusive)}, optionally by username too. An empty
     * {@code query} matches every name.
     */
    default Page<ForumUser> findActiveWithPointsBetween(String query, int min, int maxExclusive,
            Pageable pageable) {
        return findActivePatternWithPointsBetween(LikePattern.literal(query), min, maxExclusive, pageable);
    }

    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where lower(u.username) like lower(concat('%', ?1, '%')) escape '!'"
                    + " and u.trophyPoints >= ?2 and u.trophyPoints < ?3"
                    + " and u.deletedAt is null and u.emailVerifiedAt is not null")
    Page<ForumUser> findActivePatternWithPointsBetween(String pattern, int min, int maxExclusive, Pageable pageable);

    /**
     * The directory narrowed to the team (the given roles), optionally by
     * username too. An empty {@code query} matches every name.
     */
    default Page<ForumUser> findActiveWithRoleIn(String query, Collection<Role> roles, Pageable pageable) {
        return findActivePatternWithRoleIn(LikePattern.literal(query), roles, pageable);
    }

    @org.springframework.data.jpa.repository.Query(
            "select u from ForumUser u where lower(u.username) like lower(concat('%', ?1, '%')) escape '!'"
                    + " and u.role in ?2 and u.deletedAt is null and u.emailVerifiedAt is not null")
    Page<ForumUser> findActivePatternWithRoleIn(String pattern, Collection<Role> roles, Pageable pageable);
}
