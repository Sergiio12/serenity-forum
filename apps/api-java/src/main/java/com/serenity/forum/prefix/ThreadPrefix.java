package com.serenity.forum.prefix;

import com.serenity.forum.audit.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.envers.Audited;

/**
 * A staff-defined label a thread can wear, with its own visual styling.
 * XenForo calls these thread prefixes.
 */
@Audited
@Entity
@Table(name = "thread_prefixes")
public class ThreadPrefix extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "prefix_key", nullable = false, length = 40)
    private String prefixKey;

    @Column(nullable = false, length = 60)
    private String title;

    @Column(name = "css_class", nullable = false, length = 40)
    private String cssClass;

    @Column(name = "display_order", nullable = false)
    private int displayOrder = 0;

    public String getPrefixKey() {
        return prefixKey;
    }

    public void setPrefixKey(String prefixKey) {
        this.prefixKey = prefixKey;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getCssClass() {
        return cssClass;
    }

    public void setCssClass(String cssClass) {
        this.cssClass = cssClass;
    }

    public int getDisplayOrder() {
        return displayOrder;
    }

    public void setDisplayOrder(int displayOrder) {
        this.displayOrder = displayOrder;
    }
}
