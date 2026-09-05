import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const AVATAR_HUES = [205, 160, 275, 20, 340, 95, 45, 250];

/**
 * Initials avatar with a deterministic background color per username,
 * mimicking XenForo default avatars.
 */
@Component({
  selector: 'app-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="avatar" [style.background]="background()" [style.width.px]="size()" [style.height.px]="size()"
          [style.font-size.px]="size() * 0.38" [title]="username()">
      {{ initials() }}
    </span>
  `,
  styles: [`
    .avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      color: #fff;
      font-weight: 700;
      letter-spacing: 0.02em;
      flex: none;
      text-transform: uppercase;
      user-select: none;
    }
  `],
})
export class AvatarComponent {
  readonly username = input.required<string>();
  readonly size = input(36);

  readonly initials = computed(() => {
    const clean = this.username().replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]/g, '');
    return (clean.slice(0, 2) || '??').toUpperCase();
  });

  readonly background = computed(() => {
    let hash = 0;
    for (const char of this.username()) {
      hash = (hash * 31 + char.charCodeAt(0)) | 0;
    }
    const hue = AVATAR_HUES[Math.abs(hash) % AVATAR_HUES.length];
    return `linear-gradient(135deg, hsl(${hue}, 42%, 42%), hsl(${hue}, 48%, 30%))`;
  });
}
