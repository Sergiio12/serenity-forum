import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Ban } from '../../core/models/api.models';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { banProgress, durationText, liveSeconds, longDateTime, originalDuration } from './sanction-duration';

/**
 * Audit sheet of one sanction: state, live countdown with the share already
 * served, exact dates and who issued or lifted it. The console passes the
 * sanction and its clock (`now`, so the sheet ticks with the table) and
 * hears `lift` or `closed`.
 */
@Component({
  selector: 'app-ban-detail-dialog',
  standalone: true,
  imports: [RouterLink, AppIconComponent, FocusOnShowDirective, MemberHoverDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ban-detail-dialog.component.html',
  styleUrl: './ban-detail-dialog.component.scss',
})
export class BanDetailDialogComponent {

  readonly ban = input.required<Ban>();
  /** Console clock in milliseconds; the countdown and the bar follow it. */
  readonly now = input.required<number>();
  readonly lift = output<Ban>();
  readonly closed = output<void>();

  protected readonly durationText = durationText;
  protected readonly longDateTime = longDateTime;
  protected readonly originalDuration = originalDuration;

  liveSeconds(): number {
    return liveSeconds(this.ban(), this.now());
  }

  progress(): number {
    return banProgress(this.ban(), this.now());
  }

  /** Same shade rule as the sanction dialog: only a click on the backdrop itself closes. */
  dismiss(event: Event): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }
}
