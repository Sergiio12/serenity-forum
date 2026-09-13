package com.serenity.forum.user;

import com.serenity.forum.audit.AuditableEntity;
import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One login address of one account. Powers the staff investigation of
 * possibly-related accounts; raw addresses never leave the server.
 */
@Entity
@Table(name = "user_login_ips")
public class UserLoginIp extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 20)
    private String username;

    @Column(nullable = false, length = 45)
    private String ip;

    @Column(name = "used_at", nullable = false)
    private Instant usedAt;

    public UserLoginIp() {
    }

    public UserLoginIp(String username, String ip, Instant usedAt) {
        this.username = username;
        this.ip = ip;
        this.usedAt = usedAt;
    }

    public Long getId() {
        return id;
    }

    public String getUsername() {
        return username;
    }

    public String getIp() {
        return ip;
    }

    public Instant getUsedAt() {
        return usedAt;
    }
}
