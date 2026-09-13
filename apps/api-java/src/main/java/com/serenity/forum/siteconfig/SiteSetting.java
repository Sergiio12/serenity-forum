package com.serenity.forum.siteconfig;

import com.serenity.forum.audit.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.envers.Audited;

/**
 * One configuration entry of the board, stored as a plain key/value pair so
 * administrators can extend the board settings without schema changes.
 */
@Audited
@Entity
@Table(name = "site_settings")
public class SiteSetting extends AuditableEntity {

    @Id
    @Column(name = "setting_key", length = 100)
    private String key;

    @Column(name = "setting_value", length = 2000)
    private String value;

    public SiteSetting() {
        // JPA requires the no-arg constructor.
    }

    public SiteSetting(String key, String value) {
        this.key = key;
        this.value = value;
    }

    public String getKey() {
        return key;
    }

    public String getValue() {
        return value;
    }

    public void setValue(String value) {
        this.value = value;
    }
}
