import { ChangeDetectionStrategy, Component, DOCUMENT, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { RowFocus } from '../../shared/focus-on-show/row-focus';
import { ForumApi } from '../../core/forum-api.service';
import { CommunityEvent, CommunityEventPayload } from '../../core/models/api.models';
import { AvatarComponent } from '../../shared/avatar/avatar.component';
import { BreadcrumbsComponent } from '../../shared/breadcrumbs/breadcrumbs.component';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';

interface CalendarMonth {
  year: number;
  month: number;
}

/**
 * Monthly agenda for the community: public to everyone, with a small editor
 * for staff. Events deliberately use the browser's local time on screen while
 * the API keeps UTC instants, so a Spanish member and a member elsewhere see
 * the same moment in their own clocks.
 */
@Component({
  selector: 'app-events',
  standalone: true,
  imports: [BusyDirective, TPipe, FormsModule, RouterLink, AvatarComponent, BreadcrumbsComponent, AppIconComponent, MemberHoverDirective, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './events.component.html',
  styleUrl: './events.component.scss',
})
export class EventsComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly feedback = inject(FeedbackService);
  /** Tras retirar un evento el foco pasa al vecino de la lista, o al título del mes si no queda ninguno. */
  private readonly rowFocus = new RowFocus('#calendar-month', inject(DOCUMENT));
  private readonly confirm = inject(ConfirmService);

  readonly auth = inject(AuthStore);
  readonly month = signal<CalendarMonth>(this.currentMonth());
  readonly events = signal<CommunityEvent[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly formOpen = signal(false);
  readonly editing = signal<CommunityEvent | null>(null);
  readonly saving = signal(false);
  readonly deleting = signal<string | null>(null);

  /** Form fields are plain values because Angular's ngModel owns the controls. */
  title = '';
  description = '';
  startsAt = '';
  endsAt = '';
  location = '';
  meetingUrl = '';
  cancelled = false;

  readonly monthLabel = computed(() => {
    const current = this.month();
    const locale = this.i18n.locale();
    const label = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' })
      .format(new Date(current.year, current.month - 1, 1));
    // Solo la inicial en mayúscula («Octubre de 2026»): `text-transform:
    // capitalize` también subía la preposición.
    return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const current = this.month();
    this.failed.set(false);
    this.loading.set(true);
    this.api.communityEvents(current.year, current.month, 0, 100).subscribe({
      next: (page) => {
        this.events.set(page.items);
        this.loading.set(false);
        this.rowFocus.settle();
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  previousMonth(): void {
    this.shiftMonth(-1);
  }

  nextMonth(): void {
    this.shiftMonth(1);
  }

  goToToday(): void {
    this.month.set(this.currentMonth());
    this.load();
  }

  openCreate(): void {
    this.editing.set(null);
    this.title = '';
    this.description = '';
    this.startsAt = '';
    this.endsAt = '';
    this.location = '';
    this.meetingUrl = '';
    this.cancelled = false;
    this.formOpen.set(true);
  }

  openEdit(event: CommunityEvent): void {
    this.editing.set(event);
    this.title = event.title;
    this.description = event.description;
    this.startsAt = this.toLocalInput(event.startsAt);
    this.endsAt = event.endsAt ? this.toLocalInput(event.endsAt) : '';
    this.location = event.location ?? '';
    this.meetingUrl = event.meetingUrl ?? '';
    this.cancelled = event.cancelled;
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (!this.saving()) {
      this.formOpen.set(false);
      this.editing.set(null);
    }
  }

  save(): void {
    if (this.saving()) {
      return;
    }
    const start = this.toInstant(this.startsAt);
    if (!this.title.trim() || !this.description.trim() || !start) {
      this.feedback.warning(this.i18n.t('Completa el título, la descripción y una fecha de inicio válida.'));
      return;
    }
    const end = this.endsAt.trim() ? this.toInstant(this.endsAt) : null;
    if (this.endsAt.trim() && !end) {
      this.feedback.warning(this.i18n.t('La fecha de finalización no es válida.'));
      return;
    }
    const payload: CommunityEventPayload = {
      title: this.title.trim(),
      description: this.description.trim(),
      startsAt: start,
      endsAt: end,
      location: this.location.trim() || null,
      meetingUrl: this.meetingUrl.trim() || null,
      cancelled: this.cancelled,
    };
    const current = this.editing();
    this.saving.set(true);
    const request = current
      ? this.api.updateCommunityEvent(current.publicKey, payload)
      : this.api.createCommunityEvent(payload);
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.editing.set(null);
        this.feedback.success(current ? this.i18n.t('Evento actualizado.') : this.i18n.t('Evento publicado.'));
        this.load();
      },
      error: () => {
        this.saving.set(false);
        this.feedback.error(this.i18n.t('No se pudo guardar el evento. Comprueba los datos e inténtalo de nuevo.'));
      },
    });
  }

  async remove(event: CommunityEvent): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Retirar evento'),
      message: this.i18n.t('«{title}» dejará de aparecer en el calendario. Esta acción se conserva en el historial del foro.', { title: event.title }),
      confirmLabel: this.i18n.t('Retirar'),
      danger: true,
    });
    if (!confirmed || this.deleting()) {
      return;
    }
    this.deleting.set(event.publicKey);
    this.api.deleteCommunityEvent(event.publicKey).subscribe({
      next: () => {
        this.deleting.set(null);
        this.feedback.success(this.i18n.t('Evento retirado del calendario.'));
        this.rowFocus.remember(this.events().map((item) => 'event-' + item.publicKey), 'event-' + event.publicKey);
        this.load();
      },
      error: () => {
        this.deleting.set(null);
        this.feedback.error(this.i18n.t('No se pudo retirar el evento.'));
      },
    });
  }

  dayNumber(event: CommunityEvent): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { day: '2-digit' }).format(new Date(event.startsAt));
  }

  dayName(event: CommunityEvent): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'short', month: 'short' })
      .format(new Date(event.startsAt)).replace('.', '');
  }

  timeRange(event: CommunityEvent): string {
    const options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
    const start = new Intl.DateTimeFormat(this.i18n.locale(), options).format(new Date(event.startsAt));
    if (!event.endsAt) {
      return start;
    }
    const end = new Intl.DateTimeFormat(this.i18n.locale(), options).format(new Date(event.endsAt));
    return start + ' – ' + end;
  }

  isPast(event: CommunityEvent): boolean {
    return new Date(event.endsAt ?? event.startsAt).getTime() < Date.now();
  }

  private shiftMonth(delta: number): void {
    const current = this.month();
    const date = new Date(current.year, current.month - 1 + delta, 1);
    this.month.set({ year: date.getFullYear(), month: date.getMonth() + 1 });
    this.load();
  }

  private currentMonth(): CalendarMonth {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }

  private toInstant(value: string): string | null {
    const parsed = new Date(value);
    return value && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null;
  }

  private toLocalInput(value: string): string {
    const date = new Date(value);
    const pad = (part: number) => String(part).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
      + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }
}
