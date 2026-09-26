package com.serenity.forum.audit;

import jakarta.persistence.Column;
import jakarta.persistence.MappedSuperclass;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;

import org.hibernate.envers.Audited;

import java.time.Instant;

/**
 * The audit trail every table of the board carries (ADR 0006): who created the
 * row and when, who last wrote it and when, and whether it is logically deleted
 * —by whom and when—.
 *
 * <p>No record ever leaves the database. Content the community must stop seeing is
 * flagged with {@code deleted}, and each concrete entity declares
 * {@code @SQLRestriction("deleted = false")} so the flag hides the row from every
 * JPA load: derived queries, JPQL, {@code findById} and lazy associations alike.
 * Native queries are the only door that stays open, and the administration uses it
 * on purpose to read what was deleted.</p>
 *
 * <h2>Por qué callbacks y no Spring Data JPA Auditing</h2>
 *
 * <p>El listener de Spring Data sobrescribe {@code created_at} en cada persistencia,
 * y este proyecto fija fechas a mano donde importa: la semilla de demostración
 * escalona las cuentas días atrás para que el foro no parezca nacido esta mañana.
 * Los callbacks de JPA declarados aquí rellenan solo lo que falta, así que un valor
 * puesto a propósito se respeta y todo lo demás queda sellado sin que nadie tenga
 * que acordarse.</p>
 *
 * <p>{@code updated_at} queda en {@code NULL} hasta la primera modificación real:
 * nacer no es modificarse. Los {@code @Modifying} de actualización masiva no pasan
 * por aquí (no hay entidad), de modo que lo que debe quedar auditado se escribe
 * como entidad.</p>
 *
 * <p>El invariante es {@code deleted == (deletedAt != null)}: los setters lo
 * mantienen, así que una fila no puede declararse borrada sin fecha ni conservar
 * la fecha del borrado mientras es visible.</p>
 */
@Audited
@MappedSuperclass
public abstract class AuditableEntity {

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    /** Identifier of the member who created the row; {@code null} for system writes. */
    @Column(name = "created_by", updatable = false)
    private Long createdBy;

    @Column(name = "updated_at")
    private Instant updatedAt;

    /** Identifier of the member who last wrote the row; {@code null} for system writes. */
    @Column(name = "updated_by")
    private Long updatedBy;

    @Column(nullable = false)
    private boolean deleted = false;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    /** Identifier of the member who deleted the row; {@code null} for system writes. */
    @Column(name = "deleted_by")
    private Long deletedBy;

    /** Stamps the row on insertion, keeping any date the caller set on purpose. */
    @PrePersist
    void stampOnCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
        if (createdBy == null) {
            createdBy = AuditActors.currentOrNull();
        }
        if (deleted && deletedAt == null) {
            deletedAt = createdAt;
        }
    }

    /** Stamps who wrote the row and when, on every update. */
    @PreUpdate
    void stampOnUpdate() {
        updatedAt = Instant.now();
        updatedBy = AuditActors.currentOrNull();
    }

    /**
     * Flags the row as deleted and records who did it and when. Counters and
     * dependent rows are the caller's business: this only touches the trail.
     */
    public void markDeleted(Long actor) {
        markDeleted(actor, Instant.now());
    }

    /**
     * Flags the row as deleted at a given instant. Sharing the instant between a
     * parent and the rows that go with it is what lets a restore tell them apart
     * from the rows deleted on their own: a thread hidden by the staff takes its
     * messages with it, and only those come back.
     */
    public void markDeleted(Long actor, Instant moment) {
        this.deleted = true;
        this.deletedAt = moment;
        this.deletedBy = actor;
    }

    /**
     * Makes a deleted row visible again. Who deleted it and when stays in the
     * revision history, not in the row.
     */
    public void markRestored() {
        this.deleted = false;
        this.deletedAt = null;
        this.deletedBy = null;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Long getCreatedBy() {
        return createdBy;
    }

    public void setCreatedBy(Long createdBy) {
        this.createdBy = createdBy;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public Long getUpdatedBy() {
        return updatedBy;
    }

    public void setUpdatedBy(Long updatedBy) {
        this.updatedBy = updatedBy;
    }

    public boolean isDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        if (deleted) {
            if (this.deletedAt == null) {
                this.deletedAt = Instant.now();
            }
        } else {
            this.deletedAt = null;
            this.deletedBy = null;
        }
        this.deleted = deleted;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }

    public void setDeletedAt(Instant deletedAt) {
        this.deletedAt = deletedAt;
        this.deleted = deletedAt != null;
    }

    public Long getDeletedBy() {
        return deletedBy;
    }

    public void setDeletedBy(Long deletedBy) {
        this.deletedBy = deletedBy;
    }
}
