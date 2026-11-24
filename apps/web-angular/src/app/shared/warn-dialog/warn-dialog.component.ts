import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { FocusOnShowDirective } from '../focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../icon/icon.component';
import { tk } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../busy/busy.directive';

/** What the staff member sends: the reason and the points the warning weighs. */
export interface WarnSubmission {
  reason: string;
  points: number;
}

/** Same floor as the API: a warning needs a reason the member can read. */
export const WARN_REASON_MIN = 5;
/** `WarnRequest` on the API caps the reason at 300 characters. */
export const WARN_REASON_MAX = 300;
/** Same ladder as the admin console: a formal warning is rarely worth more. */
export const WARN_POINT_OPTIONS: ReadonlyArray<number> = [1, 2, 3, 5];
/** Where the ladder starts for an ordinary warning. */
export const WARN_DEFAULT_POINTS = 2;

/**
 * The formal-warning dialog of the staff, the same from a message in a
 * thread and from a member profile: one reason box with the API's limits,
 * one ladder of points shared with the admin console. The page that opens
 * it decides who receives it and whether a confirmation comes first.
 */
@Component({
  selector: 'app-warn-dialog',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent, FocusOnShowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './warn-dialog.component.html',
  styleUrl: './warn-dialog.component.scss',
})
export class WarnDialogComponent {
  /** Member who receives the warning. */
  readonly username = input.required<string>();
  /** One sentence telling the staff member what the warning does. */
  readonly intro = input(tk('El miembro verá el aviso en sus notificaciones; los puntos quedan en su historial y en el registro.'));
  /** The parent is sending the warning and the button should wait. */
  readonly busy = input(false);

  /** A valid warning, ready for the API. */
  readonly submitted = output<WarnSubmission>();
  /** The staff member closed the dialog without warning. */
  readonly cancelled = output<void>();

  readonly pointOptions = WARN_POINT_OPTIONS;
  readonly maxLength = WARN_REASON_MAX;
  readonly reason = signal('');
  readonly points = signal(WARN_DEFAULT_POINTS);
  /** Validation message under the text box, announced to assistive tech. */
  readonly error = signal<string | null>(null);

  onReasonInput(value: string): void {
    this.reason.set(value);
    if (this.error() !== null && value.trim().length >= WARN_REASON_MIN) {
      this.error.set(null);
    }
  }

  submit(): void {
    if (this.busy()) { return; }
    const reason = this.reason().trim();
    if (reason.length < WARN_REASON_MIN) {
      this.error.set(`Explica el motivo del aviso con al menos ${WARN_REASON_MIN} caracteres.`);
      return;
    }
    this.error.set(null);
    this.submitted.emit({ reason, points: this.points() });
  }

  /**
   * A click on the shade around the dialog closes it; a click inside the
   * card bubbles up to the same element and is ignored, so nothing inside
   * needs to swallow events. Escape closes it too, from wherever the focus is.
   */
  dismiss(event: Event): void {
    if (event.target === event.currentTarget) {
      this.cancel();
    }
  }

  cancel(): void {
    this.cancelled.emit();
  }
}
