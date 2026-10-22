import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Ban } from '../../core/models/api.models';
import { FeedbackService } from '../../core/feedback.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { DURATION_PRESETS, DurationPreset, durationSeconds } from './sanction-duration';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * «Nueva sanción» dialog of the moderation console: who, why and for how
 * long (permanent by default, or days/hours/minutes/seconds with presets).
 * It talks to the API itself and tells the console only that a sanction now
 * exists (`created`) or that the moderator changed their mind (`cancelled`).
 */
@Component({
  selector: 'app-new-ban-dialog',
  standalone: true,
  imports: [BusyDirective, FormsModule, AppIconComponent, FocusOnShowDirective, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-ban-dialog.component.html',
  styleUrl: './new-ban-dialog.component.scss',
})
export class NewBanDialogComponent implements OnInit {

  private readonly i18n = inject(I18nService);

  private readonly moderationApi = inject(ModerationApi);
  private readonly toast = inject(FeedbackService);

  /** Username to start with («Sancionar autor» from a report); empty for a blank dialog. */
  readonly initialTarget = input('');
  readonly created = output<Ban>();
  readonly cancelled = output<void>();

  readonly target = signal('');
  readonly reason = signal('');
  readonly permanent = signal(true);
  readonly days = signal(0);
  readonly hours = signal(0);
  readonly minutes = signal(0);
  readonly seconds = signal(0);
  readonly banning = signal(false);
  readonly durationPresets = DURATION_PRESETS;

  ngOnInit(): void {
    this.target.set(this.initialTarget());
  }

  applyDuration(preset: DurationPreset): void {
    this.permanent.set(false);
    this.days.set(preset.days);
    this.hours.set(preset.hours);
    this.minutes.set(preset.minutes);
    this.seconds.set(preset.seconds);
  }

  /**
   * A click on the shade around the dialog closes it; a click inside the
   * card bubbles up to the same element and is ignored, so nothing inside
   * needs to swallow events. Escape closes it too, from wherever the focus is.
   */
  dismiss(event: Event): void {
    if (event.target === event.currentTarget) {
      this.cancelled.emit();
    }
  }

  /** null = permanente; suma de d/h/m/s en segundos. */
  computedDurationSeconds(): number | null {
    if (this.permanent()) {
      return null;
    }
    return durationSeconds({
      days: this.days(), hours: this.hours(), minutes: this.minutes(), seconds: this.seconds(),
    });
  }

  create(): void {
    const target = this.target().trim();
    const reason = this.reason().trim();
    if (!target || !reason) {
      this.toast.error(this.i18n.t('Indica el usuario y el motivo de la sanción.'));
      return;
    }
    const duration = this.computedDurationSeconds();
    if (!this.permanent() && duration === null) {
      this.toast.error(this.i18n.t('Con duración limitada, indica días, horas, minutos o segundos.'));
      return;
    }
    this.banning.set(true);
    this.moderationApi.banUser(target, reason, duration).subscribe({
      next: (ban) => {
        this.banning.set(false);
        this.created.emit(ban);
      },
      error: (error) => {
        this.banning.set(false);
        this.toast.error(error?.error?.message ?? this.i18n.t('No se pudo aplicar la sanción.'));
      },
    });
  }
}
