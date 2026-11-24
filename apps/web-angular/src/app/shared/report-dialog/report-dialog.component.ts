import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { ReportCategory } from '../../core/models/api.models';
import { FocusOnShowDirective } from '../focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { tk } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../busy/busy.directive';

/** What the member sends: a reason and the kind of concern it is. */
export interface ReportSubmission {
  reason: string;
  category: ReportCategory;
}

/** Same floor as the API: a report shorter than this is not a report. */
export const REPORT_REASON_MIN = 5;
/** `ReportRequest` on the API caps the reason at 400 characters. */
export const REPORT_REASON_MAX = 400;

/** Error descriptions must remain unique if two overlays exist at once. */
let nextErrorId = 0;

/** Reason chips of the report dialog, mirroring XenForo's report reasons. */
export const REPORT_CATEGORIES: ReadonlyArray<{
  value: ReportCategory;
  label: string;
  hint: string;
}> = [
  { value: 'RULE_BREAK', label: tk('Rompe las normas'), hint: tk('Faltas de respeto, contenido inadecuado…') },
  { value: 'SPAM', label: tk('Spam o publicidad'), hint: tk('Promoción, bots, enlaces engañosos…') },
  { value: 'CONCERN', label: tk('Me preocupa esta persona'), hint: tk('Crees que quien escribe puede necesitar apoyo') },
] as const;

/**
 * The report dialog of a message, wherever the message lives (thread or
 * wall). It owns the reason, the category and the validation; the page that
 * opens it only decides which API call carries the submission. One dialog,
 * one set of reasons: a member learns it once.
 */
@Component({
  selector: 'app-report-dialog',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent, FocusOnShowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './report-dialog.component.html',
  styleUrl: './report-dialog.component.scss',
})
export class ReportDialogComponent {
  /** Heading of the dialog («Denunciar mensaje», «Denunciar publicación del muro»). */
  readonly title = input.required<string>();
  /** One sentence telling the member what happens with the report. */
  readonly intro = input(tk('El equipo de moderación lo revisará. Tu nombre no se muestra al autor.'));
  /** The parent is sending the report and the button should wait. */
  readonly busy = input(false);
  /** A request failure belongs inside the open dialog, not behind its backdrop. */
  readonly serverError = input<string | null>(null);

  /** A valid report, ready for the API. */
  readonly submitted = output<ReportSubmission>();
  /** The member closed the dialog without reporting. */
  readonly cancelled = output<void>();
  /** A new attempt or edit dismisses the last server error. */
  readonly edited = output<void>();

  readonly categories = REPORT_CATEGORIES;
  readonly minLength = REPORT_REASON_MIN;
  readonly maxLength = REPORT_REASON_MAX;
  readonly errorId = `report-error-${++nextErrorId}`;
  readonly reason = signal('');
  readonly category = signal<ReportCategory>('RULE_BREAK');
  /** Validation message under the text box, announced to assistive tech. */
  readonly error = signal<string | null>(null);

  selectCategory(value: ReportCategory): void {
    if (this.busy() || value === this.category()) { return; }
    this.category.set(value);
    this.edited.emit();
  }

  onReasonInput(value: string): void {
    if (this.busy()) { return; }
    if (this.reason() !== value) { this.edited.emit(); }
    this.reason.set(value);
    if (this.error() !== null && value.trim().length >= REPORT_REASON_MIN) {
      this.error.set(null);
    }
  }

  submit(): void {
    if (this.busy()) { return; }
    this.edited.emit();
    const reason = this.reason().trim();
    if (reason.length < REPORT_REASON_MIN) {
      this.error.set(tk('Explica el motivo con al menos {n} caracteres.'));
      return;
    }
    this.error.set(null);
    this.submitted.emit({ reason, category: this.category() });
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
