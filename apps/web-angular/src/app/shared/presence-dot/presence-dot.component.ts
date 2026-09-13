import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

/**
 * Presence indicator shown next to avatars and usernames: a green pulsing dot
 * when the member is online, a dim one when they are away, like XenForo does.
 */
@Component({
  selector: 'app-presence-dot',
  standalone: true,
  templateUrl: './presence-dot.component.html',
  styleUrl: './presence-dot.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PresenceDotComponent {
  @Input({ required: true }) online = false;
}
