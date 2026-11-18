import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, OnInit, effect, inject, output, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { LogEntry } from '../../core/models/moderation.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { LatestRequests } from '../../shared/latest-requests/latest-requests';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { actionLabel, actionTone } from '../../shared/moderation-actions';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { moderationSession } from './moderation-session';

/** How many entries the dashboard shows before pointing to the full log. */
export const TEAM_ACTIVITY_SIZE = 8;

/**
 * «Actividad reciente del equipo» on the moderation dashboard: the newest
 * entries of the audit log as a compact feed (who did what to whom, when),
 * so the team sees what colleagues did since the last visit without opening
 * the log. The full log, with its filters, is one click away.
 */
@Component({
  selector: 'app-team-activity',
  imports: [TPipe, AppIconComponent, RouterLink, MemberHoverDirective, RelativeTimePipe, BusyDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="team-activity" aria-labelledby="team-activity-title">
      <header class="section-head">
        <h2 #activityTitle id="team-activity-title" tabindex="-1"><app-icon name="list" [size]="16" aria-hidden="true" /> {{ 'Actividad reciente del equipo' | t }}</h2>
        <span class="spacer"></span>
        <button type="button" class="btn btn-ghost btn-sm" (click)="openLog.emit()">
          {{ 'Ver registro completo' | t }} <app-icon name="chevron-right" [size]="12" aria-hidden="true" />
        </button>
      </header>
      @if (loading() && !failed()) {
        <p class="activity-status" role="status">
          @if (hasSnapshot()) { {{ 'Actualizando la actividad…' | t }} } @else { {{ 'Cargando la actividad…' | t }} }
        </p>
        @if (!hasSnapshot()) { <div class="skeleton-block" aria-hidden="true"></div> }
      }
      @if (failed()) {
        <div class="activity-empty" role="alert">
          <span>@if (hasSnapshot()) {
            {{ 'No se pudo actualizar la actividad. Se muestra la última información disponible.' | t }}
          } @else { {{ 'No se pudo cargar la actividad reciente.' | t }} }</span>
          <button #retryActivity type="button" class="btn btn-ghost btn-sm" (click)="load()" [appBusy]="loading()">
            <app-icon name="restore" [size]="14" /> {{ loading() ? ('Reintentando…' | t) : ('Reintentar' | t) }}
          </button>
        </div>
      }
      @if (hasSnapshot() && entries().length === 0) {
        <p class="activity-empty">{{ 'Aún no hay acciones registradas.' | t }}</p>
      } @else if (hasSnapshot()) {
        <ol #activityList class="activity-list">
          @for (entry of entries(); track entry.id) {
            <li class="activity-row" [attr.data-activity-id]="entry.id">
              <span class="action-badge" [class]="'action-badge tone-' + actionTone(entry.action)">{{ actionLabel(entry.action) | t }}</span>
              <span class="activity-text">
                <a class="who" [routerLink]="['/miembros', entry.moderatorUsername]" [appMemberCard]="entry.moderatorUsername">{{ entry.moderatorUsername }}</a>
                @if (entry.targetType === 'USUARIO') {
                  <span class="arrow" aria-hidden="true">→</span>
                  <a [routerLink]="['/miembros', entry.targetLabel]" [appMemberCard]="entry.targetLabel">{{ entry.targetLabel }}</a>
                } @else if (entry.targetLabel) {
                  <span class="arrow" aria-hidden="true">→</span>
                  <span class="target">{{ entry.targetLabel }}</span>
                }
                @if (entry.detail) {
                  <span class="detail">· {{ entry.detail }}</span>
                }
              </span>
              <time class="when" [attr.datetime]="entry.createdAt">{{ entry.createdAt | timeAgo }}</time>
            </li>
          }
        </ol>
      }
    </section>
  `,
  styles: [`
    .team-activity {
      padding: 0.9rem 1.1rem;
      border: 1px solid var(--line);
      border-left: 3px solid var(--line-strong);
      border-radius: var(--radius-sm);
      background: var(--panel);
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }

    .section-head {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;

      h2 { min-width: 0; margin: 0; display: flex; align-items: center; gap: 0.4rem; font-size: 0.95rem; font-weight: 650; }
      .spacer { flex: 1; }
      button { max-width: 100%; white-space: normal; text-align: left; }
    }

    .activity-list { list-style: none; margin: 0; padding: 0; }

    /* Misma chapa que el registro (moderation.component.scss); los estilos
       de componente no cruzan, así que se repite la receta corta. */
    .action-badge {
      background: rgb(140 150 165 / 0.14);
      color: var(--text-soft);
      border-radius: var(--radius-sm);
      padding: 0.16rem 0.45rem;
      font-size: 0.76rem;
      font-weight: 600;
      max-width: 100%;
      white-space: normal;
      overflow-wrap: anywhere;

      &.tone-danger { background: var(--danger-soft); color: var(--danger-text); }
      &.tone-warn { background: var(--warn-soft); color: var(--warn); }
      &.tone-calm { background: var(--brand-soft); color: var(--brand); }
      &.tone-info { background: var(--accent-soft); color: var(--accent); }
    }

    .activity-row {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: baseline;
      gap: 0.6rem;
      padding: 0.45rem 0;
      border-top: 1px solid var(--line);
      font-size: 0.84rem;

      &:first-child { border-top: none; }

      .activity-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .who { font-weight: 600; }
      .arrow { color: var(--text-faint); margin: 0 0.25rem; }
      .target { color: var(--text-strong); }
      .detail { color: var(--text-muted); margin-left: 0.25rem; }
      .when { color: var(--text-faint); font-size: 0.76rem; white-space: nowrap; }
    }

    .activity-status { margin: 0; color: var(--text-muted); font-size: 0.86rem; }

    .activity-empty {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.86rem;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.6rem;
    }

    /* Móvil: la frase se parte en dos líneas en vez de cortarse con puntos
       suspensivos a la altura del nombre, que era lo único que cabía. */
    @media (max-width: 37.5em) {
      .activity-row { grid-template-columns: auto minmax(0, 1fr); }
      .activity-row .when { grid-column: 2; }
      .activity-row .activity-text {
        white-space: normal;
        overflow-wrap: anywhere;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
      }
    }

    /* Pantallas estrechas (320 px, o 390 con la letra del navegador ampliada): la
       insignia ya ocupaba más de media fila y la frase quedaba en 90 px; ahora la
       insignia va arriba y la frase y la hora debajo, a todo el ancho. */
    @media (max-width: 26.25em) {
      .activity-row { grid-template-columns: minmax(0, 1fr); row-gap: 0.25rem; }
      .activity-row .action-badge { justify-self: start; }
      .activity-row .when { grid-column: 1; }
    }
  `],
})
export class TeamActivityComponent implements OnInit {
  private readonly moderationApi = inject(ModerationApi);
  private readonly auth = inject(AuthStore);
  private readonly document = inject(DOCUMENT);
  private readonly requests = new LatestRequests(inject(DestroyRef));
  private readonly title = viewChild<ElementRef<HTMLElement>>('activityTitle');
  private readonly retry = viewChild<ElementRef<HTMLButtonElement>>('retryActivity');
  private readonly list = viewChild<ElementRef<HTMLOListElement>>('activityList');

  private scope = moderationSession(this.auth);
  private hadAudit = this.auth.can('moderation.audit');

  /** The team wants the full log tab. */
  readonly openLog = output<void>();

  readonly entries = signal<LogEntry[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly hasSnapshot = signal(false);
  readonly actionLabel = actionLabel;
  readonly actionTone = actionTone;

  constructor() {
    effect(() => {
      moderationSession(this.auth);
      this.auth.can('moderation.audit');
      untracked(() => this.reconcile());
    });
  }

  ngOnInit(): void { this.load(); }

  private reconcile(): void {
    const scope = moderationSession(this.auth);
    const allowed = this.auth.can('moderation.audit');
    const changed = scope !== this.scope;
    const reload = allowed && (changed || !this.hadAudit);
    this.scope = scope;
    this.hadAudit = allowed;
    if (changed || !allowed) {
      this.requests.cancel('activity');
      this.entries.set([]);
      this.hasSnapshot.set(false);
      this.failed.set(false);
      this.loading.set(false);
    }
    if (reload) { this.load(); }
  }

  load(): void {
    if (!this.auth.can('moderation.audit') || this.loading()) { return; }
    const scope = moderationSession(this.auth);
    this.loading.set(true);
    this.requests.run('activity', this.moderationApi.moderationLog(0, TEAM_ACTIVITY_SIZE), {
      next: (page) => {
        if (scope !== moderationSession(this.auth) || !this.auth.can('moderation.audit')) { this.reconcile(); return; }
        // The retry or a focused entry can disappear when the feed is replaced.
        // Leave focus alone if the person already chose another control.
        const active = this.document.activeElement;
        const row = active?.closest('.activity-row');
        const removed = row && this.list()?.nativeElement.contains(row)
          && !page.items.some((item) => String(item.id) === row.getAttribute('data-activity-id'));
        if (active === this.retry()?.nativeElement || removed) {
          this.title()?.nativeElement.focus({ preventScroll: true });
        }
        this.entries.set(page.items);
        this.hasSnapshot.set(true);
        this.failed.set(false);
        this.loading.set(false);
      },
      error: () => {
        if (scope !== moderationSession(this.auth) || !this.auth.can('moderation.audit')) { this.reconcile(); return; }
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
