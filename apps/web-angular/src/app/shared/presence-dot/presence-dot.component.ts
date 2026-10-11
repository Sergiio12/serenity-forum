import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * Presence indicator shown next to avatars and usernames: a green pulsing dot
 * when the member is online, a dim one when they are away, like XenForo does.
 */
@Component({
  imports: [TPipe],
  selector: 'app-presence-dot',
  standalone: true,
  templateUrl: './presence-dot.component.html',
  styleUrl: './presence-dot.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresenceDotComponent {
  @Input({ required: true }) online = false;
}
