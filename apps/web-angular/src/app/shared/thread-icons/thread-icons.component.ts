import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * Sticky / locked indicators for thread rows, in the style of XenForo status icons.
 */
@Component({
  imports: [TPipe],
  selector: 'app-thread-icons',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (sticky()) {
      <svg class="icon pin" viewBox="0 0 24 24" [attr.aria-label]="'Fijado' | t" role="img">
        <path fill="currentColor" d="M14 3l7 7-4 1-3 6-3-3-6 6-1-1 6-6-3-3 6-3z"/>
      </svg>
    }
    @if (locked()) {
      <svg class="icon lock" viewBox="0 0 24 24" [attr.aria-label]="'Cerrado' | t" role="img">
        <path fill="currentColor" d="M12 2a5 5 0 0 1 5 5v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v3h6V7a3 3 0 0 0-3-3z"/>
      </svg>
    }
  `,
  styles: [`
    .icon { width: 0.95rem; height: 0.95rem; vertical-align: -0.12rem; }
    .pin { color: #e0a95d; }
    .lock { color: #8fa3b0; }
    .icon + .icon { margin-left: 0.35rem; }
  `],
})
export class ThreadIconsComponent {
  readonly sticky = input(false);
  readonly locked = input(false);
}
