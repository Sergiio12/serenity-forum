import { ChangeDetectionStrategy, Component, OnInit, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { LogEntry } from '../../core/models/moderation.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { actionLabel, actionTone } from '../../shared/moderation-actions';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';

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
  imports: [TPipe, AppIconComponent, RouterLink, MemberHoverDirective, RelativeTimePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="team-activity" aria-labelledby="team-activity-title">
      <header class="section-head">
        <h2 id="team-activity-title"><app-icon name="list" [size]="16" aria-hidden="true" /> {{ 'Actividad reciente del equipo' | t }}</h2>
        <span class="spacer"></span>
        <button type="button" class="btn btn-ghost btn-sm" (click)="openLog.emit()">
          {{ 'Ver registro completo' | t }} <app-icon name="chevron-right" [size]="12" aria-hidden="true" />
        </button>
      </header>
      @if (loading()) {
        <div class="skeleton-block" aria-hidden="true"></div>
      } @else if (failed()) {
        <p class="activity-empty" role="alert">
          {{ 'No se pudo cargar la actividad reciente.' | t }}
          <button type="button" class="btn btn-ghost btn-sm" (click)="load()"><app-icon name="restore" [size]="14" /> {{ 'Reintentar' | t }}</button>
        </p>
      } @else if (entries().length === 0) {
        <p class="activity-empty">{{ 'Aún no hay acciones registradas.' | t }}</p>
      } @else {
        <ol class="activity-list">
          @for (entry of entries(); track entry.id) {
            <li class="activity-row">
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
      gap: 10px;

      h2 { margin: 0; display: flex; align-items: center; gap: 0.4rem; font-size: 0.95rem; font-weight: 650; }
      .spacer { flex: 1; }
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
      white-space: nowrap;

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

    .activity-empty {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.86rem;
      display: flex;
      align-items: center;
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

  /** The team wants the full log tab. */
  readonly openLog = output<void>();

  readonly entries = signal<LogEntry[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly actionLabel = actionLabel;
  readonly actionTone = actionTone;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.moderationApi.moderationLog(0, TEAM_ACTIVITY_SIZE).subscribe({
      next: (page) => {
        this.entries.set(page.items);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
