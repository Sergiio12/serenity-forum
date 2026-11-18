import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Ban } from '../../core/models/api.models';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { MemberHoverDirective } from '../../shared/member-hover/member-hover.directive';
import { banProgress, durationText, isExpired, liveSeconds, longDateTime, originalDuration } from './sanction-duration';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * Audit sheet of one sanction: state, live countdown with the share already
 * served, exact dates and who issued or lifted it. The console passes the
 * sanction and its clock (`now`, so the sheet ticks with the table) and
 * hears `lift` or `closed`.
 */
@Component({
  selector: 'app-ban-detail-dialog',
  standalone: true,
  imports: [RouterLink, AppIconComponent, BusyDirective, FocusOnShowDirective, MemberHoverDirective, TPipe],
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
  private readonly i18n = inject(I18nService);
  protected readonly originalDuration = originalDuration;

  protected longDateTime(iso: string | null): string {
    return longDateTime(iso, this.i18n.locale());
  }

  liveSeconds(): number {
    return liveSeconds(this.ban(), this.now());
  }

  expired(): boolean {
    return isExpired(this.ban(), this.now());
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
