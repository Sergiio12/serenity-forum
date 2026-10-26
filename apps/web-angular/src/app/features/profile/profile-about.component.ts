import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { MemberProfile } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { RelativeTimePipe } from '../../shared/relative-time/relative-time.pipe';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { shortDate } from './profile-format';
import { figuresOf, journeyOf, JourneyKind } from './profile-insights';

/**
 * The «Información» tab of a profile: who the member says they are (bio,
 * signature, the facts they chose to share), their journey in the community
 * (joined, trophies, latest thread and reply, newest first) and a few honest
 * figures (tenure, pace, reactions per message). Everything comes from the
 * profile the page already loaded; the only thing the tab asks the parent for
 * is to open the edit form when the owner has gaps to fill.
 */
@Component({
  selector: 'app-profile-about',
  imports: [RouterLink, TPipe, RelativeTimePipe, AppIconComponent],
  templateUrl: './profile-about.component.html',
  styleUrl: './profile-about.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileAboutComponent {
  private readonly i18n = inject(I18nService);

  readonly profile = input.required<MemberProfile>();
  readonly ownProfile = input(false);
  /** Gender and birthday as the parent already words them (empty when unset or hidden). */
  readonly genderLabel = input('');
  readonly birthdayLabel = input('');

  readonly edit = output<void>();

  protected readonly shortDate = (iso: string) => shortDate(iso, this.i18n.t.bind(this.i18n));

  readonly journey = computed(() => journeyOf(this.profile()));

  readonly figures = computed(() => figuresOf(this.profile()));

  /** Whether the owner still has something worth adding (bio, location or signature). */
  readonly hasGaps = computed(() => {
    const p = this.profile();
    return this.ownProfile() && (!p.bio || !p.location || !p.signature);
  });

  /** Whether the facts list has anything to show besides the join date. */
  readonly hasFacts = computed(() => {
    const p = this.profile();
    return !!(p.location || this.genderLabel() || this.birthdayLabel() || p.member.lastSeenAt || p.member.online);
  });

  iconOf(kind: JourneyKind): string {
    switch (kind) {
      case 'trophy': return 'trophy';
      case 'thread': return 'message';
      case 'post': return 'reply';
      default: return 'calendar';
    }
  }

  /** "1,8" in Spanish, "1.8" in English: the locale decides the decimal mark. */
  decimal(value: number): string {
    return new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 1 }).format(value);
  }
}
