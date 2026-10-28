import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

const AVATAR_HUES = [205, 160, 275, 20, 340, 95, 45, 250];

/**
 * Displays a sanitized profile image when one exists and falls back to the
 * deterministic initials avatar. The URL is optional so old API responses and
 * lightweight username-only rows remain compatible during a rolling deploy.
 */
@Component({
  selector: 'app-avatar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (imageUrl(); as url) {
      <img class="avatar avatar-image" [src]="url" [style.width.px]="size()" [style.height.px]="size()"
           [attr.alt]="username()" [title]="username()" (error)="imageFailed(url)" />
    } @else {
      <span class="avatar" [style.background]="background()" [style.width.px]="size()" [style.height.px]="size()"
            [style.font-size.px]="size() * 0.38" [title]="username()" aria-hidden="true">
        {{ initials() }}
      </span>
    }
  `,
  styles: [`
    /* La hoja de la marca, también en las personas: dos esquinas abiertas y
       dos casi rectas. Las iniciales van en la serif de la casa. */
    .avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--radius-leaf, 50%);
      color: #fff;
      font-family: var(--font-display, Georgia, serif);
      font-weight: 600;
      letter-spacing: 0.01em;
      flex: none;
      text-transform: uppercase;
      user-select: none;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
    }

    .avatar-image {
      object-fit: cover;
      object-position: center;
      background: var(--panel-raised, #d9dfe4);
    }
  `],
})
export class AvatarComponent {
  readonly username = input.required<string>();
  readonly avatarUrl = input<string | null | undefined>(null);
  readonly size = input(36);
  private readonly failedUrl = signal<string | null>(null);

  readonly imageUrl = computed(() => {
    const url = this.avatarUrl();
    return url && this.failedUrl() !== url ? url : null;
  });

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
    // Both ends keep the white initials readable even for the brighter hues.
    return `linear-gradient(135deg, hsl(${hue}, 42%, 35%), hsl(${hue}, 48%, 30%))`;
  });

  imageFailed(url: string): void {
    this.failedUrl.set(url);
  }
}
