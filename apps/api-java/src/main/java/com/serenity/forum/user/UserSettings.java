package com.serenity.forum.user;

import com.serenity.forum.audit.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Personal settings of a member: notification preferences, privacy policies
 * and profile personalization. One row per member, created on first use.
 */
@Entity
@Table(name = "user_settings")
public class UserSettings extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", unique = true)
    private ForumUser user;

    @Column(nullable = false)
    private boolean showOnline = true;

    /** Who may open private conversations with this member. */
    @Column(name = "dm_policy", nullable = false, length = 10)
    private String dmPolicy = "EVERYONE";

    /** Who may write on this member's wall. */
    @Column(name = "wall_policy", nullable = false, length = 10)
    private String wallPolicy = "EVERYONE";

    @Column(name = "notify_replies", nullable = false)
    private boolean notifyReplies = true;

    @Column(name = "notify_mentions", nullable = false)
    private boolean notifyMentions = true;

    @Column(name = "notify_likes", nullable = false)
    private boolean notifyLikes = true;

    @Column(name = "notify_messages", nullable = false)
    private boolean notifyMessages = true;

    @Column(name = "notify_follows", nullable = false)
    private boolean notifyFollows = true;

    @Column(name = "signature_enabled", nullable = false)
    private boolean signatureEnabled = true;

    @Column(name = "cover_style", nullable = false, length = 10)
    private String coverStyle = "AURORA";

    /**
     * End of the wellbeing pause the member asked for, or null. While it is in
     * the future, social notifications are stored but not pushed live and the
     * SPA hides its counters; safety notices always get through.
     */
    @Column(name = "quiet_until")
    private Instant quietUntil;

    /**
     * Language the member chose in the interface ({@code es}, {@code en}), or
     * null when nothing was chosen: the browser decides on screen and the
     * emails go out in Spanish.
     */
    @Column(name = "lang", length = 5)
    private String lang;

    /**
     * Whether the profile shows the day and month of birth, the age and the
     * birthday widget entry. The full date never leaves the server for anybody
     * but the member (S-06, ADR 0033).
     */
    @Column(name = "show_birthday", nullable = false)
    private boolean showBirthday = true;

    public Long getId() {
        return id;
    }

    public ForumUser getUser() {
        return user;
    }

    public void setUser(ForumUser user) {
        this.user = user;
    }

    public boolean isShowOnline() {
        return showOnline;
    }

    public void setShowOnline(boolean showOnline) {
        this.showOnline = showOnline;
    }

    public String getDmPolicy() {
        return dmPolicy;
    }

    public void setDmPolicy(String dmPolicy) {
        this.dmPolicy = dmPolicy;
    }

    public String getWallPolicy() {
        return wallPolicy;
    }

    public void setWallPolicy(String wallPolicy) {
        this.wallPolicy = wallPolicy;
    }

    public boolean isNotifyReplies() {
        return notifyReplies;
    }

    public void setNotifyReplies(boolean notifyReplies) {
        this.notifyReplies = notifyReplies;
    }

    public boolean isNotifyMentions() {
        return notifyMentions;
    }

    public void setNotifyMentions(boolean notifyMentions) {
        this.notifyMentions = notifyMentions;
    }

    public boolean isNotifyLikes() {
        return notifyLikes;
    }

    public void setNotifyLikes(boolean notifyLikes) {
        this.notifyLikes = notifyLikes;
    }

    public boolean isNotifyMessages() {
        return notifyMessages;
    }

    public void setNotifyMessages(boolean notifyMessages) {
        this.notifyMessages = notifyMessages;
    }

    public boolean isNotifyFollows() {
        return notifyFollows;
    }

    public void setNotifyFollows(boolean notifyFollows) {
        this.notifyFollows = notifyFollows;
    }

    public boolean isSignatureEnabled() {
        return signatureEnabled;
    }

    public void setSignatureEnabled(boolean signatureEnabled) {
        this.signatureEnabled = signatureEnabled;
    }

    public String getCoverStyle() {
        return coverStyle;
    }

    public void setCoverStyle(String coverStyle) {
        this.coverStyle = coverStyle;
    }

    public Instant getQuietUntil() {
        return quietUntil;
    }

    public void setQuietUntil(Instant quietUntil) {
        this.quietUntil = quietUntil;
    }

    public String getLang() {
        return lang;
    }

    public void setLang(String lang) {
        this.lang = lang;
    }

    /** Whether the wellbeing pause is running at the given instant. */
    public boolean isPaused(Instant now) {
        return quietUntil != null && quietUntil.isAfter(now);
    }
    public boolean isShowBirthday() {
        return showBirthday;
    }

    public void setShowBirthday(boolean showBirthday) {
        this.showBirthday = showBirthday;
    }
}
