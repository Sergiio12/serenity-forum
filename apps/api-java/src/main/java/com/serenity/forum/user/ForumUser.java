package com.serenity.forum.user;

import com.serenity.forum.audit.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

import java.time.Instant;

/**
 * A registered member of the community.
 *
 * <p>Counters ({@code postCount}, {@code likesReceived}, {@code trophyPoints}) are denormalized
 * and kept consistent inside the service transactions that create posts or likes.</p>
 *
 * <p>Deleting an account does not remove it: it tombstones it. The tombstone lives
 * in the inherited {@code deletedAt} and {@code deleted} of
 * {@link com.serenity.forum.audit.AuditableEntity} —V15 introduced the date, V27
 * the flag— and means the member cannot log in and disappears from every listing,
 * while the content they wrote keeps the thread history and the staff can still
 * investigate the account. Unlike the rest of the entities, {@code ForumUser} does
 * not declare {@code @SQLRestriction("deleted = false")}: whether a tombstone is
 * visible depends on who asks —the search by author answers 404, the related
 * accounts of the moderation panel do show it—, so that decision belongs to each
 * service rather than to a blanket filter.</p>
 */
@Audited
@Entity
@Table(name = "users")
public class ForumUser extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 20)
    private String username;

    /*
     * Personal and secret fields are kept out of the revision history (S-17,
     * ADR 0034): users_aud answers "who changed this row and when", never
     * "what was the hash, the e-mail or the address at the time".
     */
    @NotAudited
    @Column(nullable = false, unique = true, length = 120)
    private String email;

    @NotAudited
    @Column(nullable = false)
    private String passwordHash;

    @NotAudited
    @Column(length = 500)
    private String bio;

    /** Random storage key of the sanitized profile avatar, never a client path. */
    @NotAudited
    @Column(name = "avatar_key", length = 80)
    private String avatarKey;

    @NotAudited
    @Column(length = 100)
    private String location;

    @NotAudited
    @Column(length = 300)
    private String signature;

    @Column(nullable = false)
    @Enumerated(EnumType.STRING)
    private Role role = Role.MEMBER;

    @NotAudited
    @Column(nullable = false)
    private Instant lastSeenAt = Instant.now();

    /** Bumped to invalidate every previously issued session token. */
    @NotAudited
    @Column(name = "token_version", nullable = false)
    private int tokenVersion = 0;

    /** Address of the last successful access, for staff investigations only. */
    @NotAudited
    @Column(name = "last_ip", length = 45)
    private String lastIp;

    /** Base32 shared secret of the TOTP second factor, empty until set up. */
    @NotAudited
    @Column(name = "totp_secret", length = 64)
    private String totpSecret;

    @Column(name = "totp_enabled", nullable = false)
    private boolean totpEnabled = false;

    /** Self-described gender: MALE, FEMALE, OTHER or null when undisclosed. */
    @NotAudited
    @Column(length = 10)
    private String gender;

    /** Section of the forum the member is currently viewing, for "viewing X". */
    @NotAudited
    @Column(length = 80)
    private String lastSection;

    @NotAudited
    @Column(name = "birth_date")
    private java.time.LocalDate birthDate;

    @NotAudited
    @Column(nullable = false)
    private long postCount = 0;

    @NotAudited
    @Column(nullable = false)
    private long likesReceived = 0;

    @NotAudited
    @Column(nullable = false)
    private int trophyPoints = 0;

    @Column(nullable = false)
    private boolean banned = false;

    @Column(length = 300)
    private String banReason;

    @Column
    private Instant mutedUntil;

    @Column(length = 300)
    private String mutedReason;

    /**
     * When the member asked to leave (ADR 0018); the account keeps working
     * until the reflection period ends and the nightly task applies the
     * tombstone. Null when no request is open. Not audited: it is a pending
     * intention, not a fact about the account.
     */
    @NotAudited
    @Column(name = "deletion_requested_at")
    private Instant deletionRequestedAt;

    /**
     * When the e-mail address was confirmed (ADR 0035). Null while the member
     * has not opened the verification link; accounts older than V56 carry
     * their creation instant. Confirmed by default so that every other way of
     * creating a member —seed, imports— yields a usable account; only the
     * registration with a mail relay clears it. Not audited: a state, not a
     * decision.
     */
    @NotAudited
    @Column(name = "email_verified_at")
    private Instant emailVerifiedAt = Instant.now();

    public Long getId() {
        return id;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public String getBio() {
        return bio;
    }

    public void setBio(String bio) {
        this.bio = bio;
    }

    public String getAvatarKey() {
        return avatarKey;
    }

    public void setAvatarKey(String avatarKey) {
        this.avatarKey = avatarKey;
    }

    /**
     * @return the public location (city/region) the member chose to share.
     */
    public String getLocation() {
        return location;
    }

    public void setLocation(String location) {
        this.location = location;
    }

    /**
     * @return the short signature shown under this member's messages.
     */
    public String getSignature() {
        return signature;
    }

    public void setSignature(String signature) {
        this.signature = signature;
    }

    public Role getRole() {
        return role;
    }

    public void setRole(Role role) {
        this.role = role;
    }

    public String getGender() {
        return gender;
    }

    public void setGender(String gender) {
        this.gender = gender;
    }

    public String getLastSection() {
        return lastSection;
    }

    public void setLastSection(String lastSection) {
        this.lastSection = lastSection;
    }

    public Instant getLastSeenAt() {
        return lastSeenAt;
    }

    public int getTokenVersion() {
        return tokenVersion;
    }

    public void setTokenVersion(int tokenVersion) {
        this.tokenVersion = tokenVersion;
    }

    public String getLastIp() {
        return lastIp;
    }

    public void setLastIp(String lastIp) {
        this.lastIp = lastIp;
    }

    public java.time.LocalDate getBirthDate() {
        return birthDate;
    }

    public void setBirthDate(java.time.LocalDate birthDate) {
        this.birthDate = birthDate;
    }

    public void setLastSeenAt(Instant lastSeenAt) {
        this.lastSeenAt = lastSeenAt;
    }

    public long getPostCount() {
        return postCount;
    }

    public void setPostCount(long postCount) {
        this.postCount = postCount;
    }

    public long getLikesReceived() {
        return likesReceived;
    }

    public void setLikesReceived(long likesReceived) {
        this.likesReceived = likesReceived;
    }

    public int getTrophyPoints() {
        return trophyPoints;
    }

    public void setTrophyPoints(int trophyPoints) {
        this.trophyPoints = trophyPoints;
    }

    /**
     * @return {@code true} when the member belongs to the moderation team.
     */
    public boolean isStaff() {
        return role == Role.STAFF || role == Role.ADMIN;
    }

    /**
     * @return {@code true} when the member holds the highest role.
     */
    public boolean isAdmin() {
        return role == Role.ADMIN;
    }

    public boolean isBanned() {
        return banned;
    }

    public void setBanned(boolean banned) {
        this.banned = banned;
    }

    public String getBanReason() {
        return banReason;
    }

    public void setBanReason(String banReason) {
        this.banReason = banReason;
    }

    public Instant getMutedUntil() {
        return mutedUntil;
    }

    public void setMutedUntil(Instant mutedUntil) {
        this.mutedUntil = mutedUntil;
    }

    public Instant getDeletionRequestedAt() {
        return deletionRequestedAt;
    }

    public void setDeletionRequestedAt(Instant deletionRequestedAt) {
        this.deletionRequestedAt = deletionRequestedAt;
    }

    public String getMutedReason() {
        return mutedReason;
    }

    public void setMutedReason(String mutedReason) {
        this.mutedReason = mutedReason;
    }

    /**
     * @return {@code true} while an active silence is in force.
     */
    public boolean isMuted() {
        return isMuted(Instant.now());
    }

    /**
     * The same question against a given instant. The silence is a comparison
     * with the clock, and a comparison with the clock cannot be tested on a
     * fixed date: whoever runs the suite decides whether the deadline has
     * passed. Callers in production keep using the wall clock.
     */
    public boolean isMuted(Instant now) {
        return mutedUntil != null && mutedUntil.isAfter(now);
    }

    public String getTotpSecret() {
        return totpSecret;
    }

    public void setTotpSecret(String totpSecret) {
        this.totpSecret = totpSecret;
    }

    public boolean isTotpEnabled() {
        return totpEnabled;
    }

    public void setTotpEnabled(boolean totpEnabled) {
        this.totpEnabled = totpEnabled;
    }

    public Instant getEmailVerifiedAt() {
        return emailVerifiedAt;
    }

    public void setEmailVerifiedAt(Instant emailVerifiedAt) {
        this.emailVerifiedAt = emailVerifiedAt;
    }

    /** Whether the address was confirmed; pending accounts cannot sign in. */
    public boolean isEmailVerified() {
        return emailVerifiedAt != null;
    }
}
