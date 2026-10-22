import { DOCUMENT, Injectable, Injector, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { NavigationStart, Router, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { filter } from 'rxjs';

import { I18nService } from './i18n.service';

/** Suffix every page title ends with. */
export const TITLE_SUFFIX = ' — Serenity';

/** A section inside a page: a console tab, a tag. `literal` = not a dictionary key. */
export interface TitleSection {
  label: string;
  literal?: boolean;
}

/**
 * Título de cada ruta en el idioma de la interfaz. `app.routes.ts` declara el
 * nombre de la página en castellano (`title: tk('Miembros')`); aquí se traduce
 * y se le añade el sufijo del sitio. Una página con secciones (la pestaña
 * abierta de una consola, la etiqueta) anuncia la suya con `setSection` y el
 * título queda «Sanciones · Moderación — Serenity»; cada navegación la borra.
 * Las páginas con título propio (el hilo, el perfil, el foro) lo fijan con
 * `Title.setTitle` y mandan.
 *
 * Si cambia el idioma con la página abierta, el título se vuelve a escribir,
 * salvo si alguien lo sustituyó entretanto. Cambiar solo la consulta o el
 * ancla (pestañas, páginas) no toca el título: la página sigue siendo la misma.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {

  private readonly title = inject(Title);
  private readonly i18n = inject(I18nService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  private readonly section = signal<TitleSection | null>(null);
  private pageName: string | null = null;
  private applied: string | null = null;
  private lastPath: string | null = null;
  private watching = false;

  constructor() {
    super();
    effect(() => {
      this.i18n.lang();
      const section = this.section();
      if (this.pageName !== null && (section !== null || this.document.title === this.applied)) {
        this.apply();
      }
    });
  }

  /** The open section of the current page; `null` leaves the page name alone. */
  setSection(section: TitleSection | null): void {
    this.section.set(section);
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.watchNavigations();
    const name = this.buildTitle(snapshot);
    const path = snapshot.url.split(/[?#]/)[0];
    const samePage = path === this.lastPath;
    this.lastPath = path;
    if (name === undefined || samePage) {
      return;
    }
    this.pageName = name;
    this.apply();
  }

  private apply(): void {
    const section = this.section();
    const head = section === null ? '' : `${section.literal ? section.label : this.i18n.t(section.label)} · `;
    this.applied = `${head}${this.i18n.t(this.pageName ?? '')}${TITLE_SUFFIX}`;
    this.title.setTitle(this.applied);
  }

  /**
   * A page's section dies with the page: cleared when the next navigation
   * starts, before the new page can announce its own. The router is looked up
   * lazily (it owns this strategy; injecting it in the constructor would loop).
   */
  private watchNavigations(): void {
    if (this.watching) {
      return;
    }
    this.watching = true;
    this.injector.get(Router).events
      .pipe(filter((event): event is NavigationStart => event instanceof NavigationStart))
      .subscribe((event) => {
        if (event.url.split(/[?#]/)[0] !== this.lastPath) {
          this.section.set(null);
        }
      });
  }
}
