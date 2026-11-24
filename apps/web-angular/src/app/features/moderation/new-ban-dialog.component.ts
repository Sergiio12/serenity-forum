import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { FeedbackService } from '../../core/feedback.service';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { DURATION_PRESETS, DurationPreset, durationSeconds } from './sanction-duration';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';

export interface NewBanDraft {
  target: string;
  reason: string;
  permanent: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

export interface NewBanSubmission {
  target: string;
  reason: string;
  duration: number | null;
  draft: NewBanDraft;
}

/**
 * «Nueva sanción» collects and validates the draft. The console owns the
 * request so closing this dialog does not make a pending POST disappear.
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

  private readonly toast = inject(FeedbackService);

  /** Username to start with («Sancionar autor» from a report); empty for a blank dialog. */
  readonly initialTarget = input('');
  /** A submitted draft is retained in memory if the dialog was closed while the request failed. */
  readonly initialDraft = input<NewBanDraft | null>(null);
  readonly banning = input(false);
  readonly submitted = output<NewBanSubmission>();
  readonly cancelled = output<void>();

  readonly target = signal('');
  readonly reason = signal('');
  readonly permanent = signal(true);
  readonly days = signal(0);
  readonly hours = signal(0);
  readonly minutes = signal(0);
  readonly seconds = signal(0);
  readonly durationPresets = DURATION_PRESETS;

  ngOnInit(): void {
    const draft = this.initialDraft();
    this.target.set(draft?.target ?? this.initialTarget());
    if (draft) {
      this.reason.set(draft.reason);
      this.permanent.set(draft.permanent);
      this.days.set(draft.days); this.hours.set(draft.hours);
      this.minutes.set(draft.minutes); this.seconds.set(draft.seconds);
    }
  }

  applyDuration(preset: DurationPreset): void {
    if (this.banning()) { return; }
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
    if (this.banning()) { return; }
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
    this.submitted.emit({
      target, reason, duration,
      draft: { target: this.target(), reason: this.reason(), permanent: this.permanent(),
        days: this.days(), hours: this.hours(), minutes: this.minutes(), seconds: this.seconds() },
    });
  }
}
