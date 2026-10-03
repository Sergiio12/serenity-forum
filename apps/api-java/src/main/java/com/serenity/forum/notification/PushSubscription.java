package com.serenity.forum.notification;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.user.ForumUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

/**
 * One browser endpoint registered to receive notifications outside the open
 * forum tab. The endpoint and its two public keys are not rendered anywhere;
 * they are only inputs to the Web Push delivery protocol.
 */
@Audited
@Entity
@SQLRestriction("deleted = false")
@Table(name = "push_subscriptions")
public class PushSubscription extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    @NotAudited
    @Column(nullable = false, length = 2048)
    private String endpoint;

    @NotAudited
    @Column(nullable = false, length = 200)
    private String p256dh;

    @NotAudited
    @Column(nullable = false, length = 100)
    private String auth;

    public Long getId() {
        return id;
    }

    public ForumUser getUser() {
        return user;
    }

    public void setUser(ForumUser user) {
        this.user = user;
    }

    public String getEndpoint() {
        return endpoint;
    }

    public void setEndpoint(String endpoint) {
        this.endpoint = endpoint;
    }

    public String getP256dh() {
        return p256dh;
    }

    public void setP256dh(String p256dh) {
        this.p256dh = p256dh;
    }

    public String getAuth() {
        return auth;
    }

    public void setAuth(String auth) {
        this.auth = auth;
    }
}
