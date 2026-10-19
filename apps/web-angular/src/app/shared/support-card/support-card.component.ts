import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { HelpCountryService, HelpWrite, telHref, writeHref } from '../../core/help-country.service';
import { SupportNudgeService } from '../../core/support-nudge.service';
import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * The calm card offered to a member right after a difficult message. It
 * accompanies: it does not diagnose, it does not mention any detection, and
 * it closes with one click. The numbers follow the country chosen on the
 * help page (`HelpCountryService`), Spain when nothing was chosen.
 */
@Component({
  selector: 'app-support-card',
  standalone: true,
  imports: [TPipe, RouterLink, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (nudge.visible()) {
      <aside class="support-card" role="status" aria-live="polite" aria-labelledby="support-card-title">
        <span class="support-icon" aria-hidden="true"><app-icon name="heart" [size]="18" /></span>
        <div class="support-body">
          <h2 id="support-card-title">{{ 'Gracias por contarlo aquí' | t }}</h2>
          <p>
            {{ 'Si ahora mismo lo estás pasando mal, no tienes que atravesarlo en soledad. Hay personas disponibles para escucharte a cualquier hora, de forma gratuita y confidencial.' | t }}
          </p>
          <ul class="support-lines">
            @if (country().crisis.tel; as tel) {
              <li><a [href]="href(tel)"><app-icon name="megaphone" [size]="13" /> {{ 'Línea {tel}' | t: { tel: tel } }}</a> <small>{{ country().crisis.note }}</small></li>
            }
            <li><a [href]="href(country().emergency)"><app-icon name="megaphone" [size]="13" /> {{ country().emergency }}</a> <small>{{ 'emergencias, si hay peligro inmediato' | t }}</small></li>
            @if (country().write; as write) {
              <li>
                <a [href]="writeHref(write)" [attr.target]="write.sms ? null : '_blank'" [attr.rel]="write.sms ? null : 'noopener'"><app-icon name="mail" [size]="13" /> {{ write.label }}</a>
                <small>{{ 'si prefieres escribir: {detail}' | t: { detail: write.detail } }}</small>
              </li>
            }
            <li><a routerLink="/ayuda" (click)="nudge.dismiss()"><app-icon name="book" [size]="13" /> {{ 'Recursos de ayuda' | t }}</a> <small>{{ 'otros países y maneras de pedir apoyo' | t }}</small></li>
          </ul>
          <p class="support-note">{{ 'Este foro no sustituye la atención profesional; el equipo está cerca si lo necesitas.' | t }}</p>
        </div>
        <button type="button" class="support-close" (click)="nudge.dismiss()" [attr.aria-label]="'Cerrar' | t">
          <app-icon name="close" [size]="14" />
        </button>
      </aside>
    }
  `,
  styles: [`
    .support-card {
      position: fixed;
      right: max(1rem, env(safe-area-inset-right));
      bottom: max(calc(1rem + var(--dock-h, 0px)), env(safe-area-inset-bottom));
      z-index: 60;
      display: grid;
      grid-template-columns: auto 1fr auto;
      gap: .75rem;
      width: min(26rem, calc(100vw - 2rem));
      padding: 1rem 1rem 1rem 1.1rem;
      border-radius: 14px;
      border: 1px solid var(--border, #d9e2ec);
      background: var(--surface-elevated, var(--surface, #fff));
      color: var(--text, #1c2b36);
      box-shadow: 0 14px 40px rgba(20, 40, 60, .18);
      animation: support-in .3s ease-out;
    }
    @media (prefers-reduced-motion: reduce) { .support-card { animation: none; } }
    @keyframes support-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    .support-icon {
      display: inline-grid; place-items: center; width: 2.1rem; height: 2.1rem; border-radius: 50%;
      background: var(--accent-soft, #e8f3ee); color: var(--accent, #2f7a5f);
    }
    h2 { margin: 0 0 .3rem; font-size: 1rem; }
    p { margin: 0 0 .5rem; font-size: .9rem; line-height: 1.45; }
    .support-lines { list-style: none; margin: 0 0 .5rem; padding: 0; display: grid; gap: .3rem; }
    .support-lines a { display: inline-flex; align-items: center; gap: .3rem; font-weight: 600; }
    .support-lines small { color: var(--text-muted, #5b6b78); margin-left: .3rem; }
    .support-note { margin: 0; font-size: .78rem; color: var(--text-muted, #5b6b78); }
    .support-close {
      align-self: start; border: 0; background: transparent; color: inherit; cursor: pointer;
      padding: .2rem; border-radius: 8px;
    }
    .support-close:hover, .support-close:focus-visible { background: var(--surface-muted, #f0f4f7); }
  `],
})
export class SupportCardComponent {
  readonly nudge = inject(SupportNudgeService);
  protected readonly country = inject(HelpCountryService).country;

  protected href(tel: string): string {
    return telHref(tel);
  }

  protected writeHref(write: HelpWrite): string {
    return writeHref(write);
  }
}
